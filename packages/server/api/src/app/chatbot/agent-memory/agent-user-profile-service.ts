import { apId, UserProfile } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { repoFactory } from '../../core/db/repo-factory'
import { AgentUserProfileEntity, AgentUserProfileSchema } from './agent-user-profile-entity'
import { agentLLMProvider } from './local-llm-stubs'
import { generateText } from 'ai'
import { estimateTokens } from './local-llm-stubs'

const profileRepo = repoFactory(AgentUserProfileEntity)

// Maximum dialectic history entries to keep (prevents unbounded growth)
const MAX_DIALECTIC_ENTRIES = 20
// Maximum tokens for the profile block injected into system prompt
const MAX_PROFILE_TOKENS = 300

export const agentUserProfileService = (log: FastifyBaseLogger) => ({

    async getOrCreate(params: {
        chatIdentityId: string
        projectId: string
        platformId: string
    }): Promise<AgentUserProfileSchema> {
        const { chatIdentityId, projectId, platformId } = params

        const existing = await profileRepo().findOneBy({
            chatIdentityId,
            projectId,
        })
        if (existing) return existing

        try {
            const id = apId()
            const newProfile = profileRepo().create({
                id,
                chatIdentityId,
                projectId,
                platformId,
                profile: {},
                profileVersion: 1,
                lastUpdatedFromSessionId: null,
            })
            return await profileRepo().save(newProfile)
        }
        catch (err: unknown) {
            // Handle race condition: another request created the profile
            if (err instanceof Error && (err.message?.includes('duplicate key') || err.message?.includes('UNIQUE constraint'))) {
                const retry = await profileRepo().findOneBy({
                    chatIdentityId,
                    projectId,
                })
                if (retry) return retry
            }
            throw err
        }
    },

    async getProfileForPrompt(params: {
        chatIdentityId: string
        projectId: string
    }): Promise<string | null> {
        const { chatIdentityId, projectId } = params

        const record = await profileRepo().findOneBy({
            chatIdentityId,
            projectId,
        })
        if (!record) return null

        const profile = record.profile as UserProfile
        if (!profile || Object.keys(profile).length === 0) return null

        const lines: string[] = ['## User Profile']

        if (profile.communicationStyle) {
            lines.push(`- Communication: ${profile.communicationStyle}`)
        }
        if (profile.expertiseAreas && profile.expertiseAreas.length > 0) {
            lines.push(`- Expertise: ${profile.expertiseAreas.join(', ')}`)
        }
        if (profile.preferences && profile.preferences.length > 0) {
            lines.push(`- Preferences: ${profile.preferences.join(', ')}`)
        }
        if (profile.goals && profile.goals.length > 0) {
            lines.push(`- Goals: ${profile.goals.join(', ')}`)
        }
        if (profile.personalityTraits && profile.personalityTraits.length > 0) {
            lines.push(`- Personality: ${profile.personalityTraits.join(', ')}`)
        }
        if (profile.contextNeeds) {
            lines.push(`- Context needs: ${profile.contextNeeds}`)
        }

        // Include recent dialectic syntheses (the reconciled understanding)
        if (profile.dialecticHistory && profile.dialecticHistory.length > 0) {
            const recentSyntheses = profile.dialecticHistory
                .slice(-5)
                .map(e => `- Evolved understanding: ${e.synthesis}`)
            lines.push(...recentSyntheses)
        }

        const result = lines.join('\n')

        // Enforce token budget — truncate if needed
        if (estimateTokens(result) > MAX_PROFILE_TOKENS) {
            // Drop dialectic history first, then truncate arrays
            const shortLines = lines.filter(l => !l.startsWith('- Evolved understanding:'))
            const shortResult = shortLines.join('\n')
            if (estimateTokens(shortResult) > MAX_PROFILE_TOKENS) {
                return shortResult.slice(0, MAX_PROFILE_TOKENS * 3.5) + '...'
            }
            return shortResult
        }

        return result
    },

    async updateProfileDialectically(params: {
        chatIdentityId: string
        projectId: string
        platformId: string
        conversationMessages: Array<{ role: string, content: string }>
        sessionId: string
    }): Promise<void> {
        const { chatIdentityId, projectId, platformId, conversationMessages, sessionId } = params

        try {
            // Get or create the profile
            const record = await agentUserProfileService(log).getOrCreate({
                chatIdentityId,
                projectId,
                platformId,
            })

            const existingProfile = record.profile as UserProfile

            // Format conversation for analysis
            const conversationText = conversationMessages
                .slice(-10) // Only analyze last 10 messages to keep cost low
                .map(m => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content.slice(0, 1000)}`)
                .join('\n\n')

            if (conversationText.trim().length < 20) return

            const prompt = buildDialecticPrompt(existingProfile, conversationText)

            // Use a cheap, fast model for profile analysis
            const config = await agentLLMProvider(log).resolveConfig({
                platformId,
                aiProvider: 'anthropic',
                modelName: 'claude-haiku-4-5-20251001',
                temperature: 0.2,
                maxTokens: 1024,
                maxSteps: 1,
            })
            const model = agentLLMProvider(log).buildModel(config)

            let result
            try {
                result = await generateText({
                    model,
                    system: prompt,
                    messages: [{ role: 'user', content: 'Analyze this conversation and update the user profile.' }],
                    maxOutputTokens: 1024,
                })
            }
            catch (llmErr) {
                log.warn({ err: llmErr, chatIdentityId }, 'LLM call failed in updateProfileDialectically, skipping')
                return
            }

            const responseText = result.text.trim()
            if (!responseText) return

            let updatedProfile: UserProfile
            try {
                let jsonStr = responseText.replace(/^```json?\s*/m, '').replace(/\s*```$/m, '')
                const braceStart = jsonStr.indexOf('{')
                const braceEnd = jsonStr.lastIndexOf('}')
                if (braceStart >= 0 && braceEnd > braceStart) {
                    jsonStr = jsonStr.slice(braceStart, braceEnd + 1)
                }
                updatedProfile = JSON.parse(jsonStr)
            }
            catch {
                log.warn({ responseText: responseText.slice(0, 200) }, 'Dialectic profile update returned non-JSON, skipping')
                return
            }

            // Validate and sanitize the profile
            if (typeof updatedProfile !== 'object' || updatedProfile === null) return

            // Merge dialectic history: keep existing entries + new ones, cap at MAX
            const existingHistory = existingProfile.dialecticHistory ?? []
            const newHistory = updatedProfile.dialecticHistory ?? []
            updatedProfile.dialecticHistory = [...existingHistory, ...newHistory].slice(-MAX_DIALECTIC_ENTRIES)

            // Cap array fields to reasonable sizes
            if (updatedProfile.expertiseAreas) updatedProfile.expertiseAreas = updatedProfile.expertiseAreas.slice(0, 20)
            if (updatedProfile.preferences) updatedProfile.preferences = updatedProfile.preferences.slice(0, 20)
            if (updatedProfile.goals) updatedProfile.goals = updatedProfile.goals.slice(0, 15)
            if (updatedProfile.personalityTraits) updatedProfile.personalityTraits = updatedProfile.personalityTraits.slice(0, 10)

            // Persist with optimistic locking — only update if version hasn't changed
            const updateResult = await profileRepo().update(
                { id: record.id, profileVersion: record.profileVersion },
                {
                    profile: updatedProfile,
                    profileVersion: record.profileVersion + 1,
                    lastUpdatedFromSessionId: sessionId,
                    updated: new Date().toISOString(),
                } as any,
            )

            if (updateResult.affected === 0) {
                log.info({ chatIdentityId }, 'User profile was concurrently updated, skipping this update')
                return
            }

            log.info(
                { chatIdentityId, projectId, version: record.profileVersion + 1, dialecticEntries: updatedProfile.dialecticHistory?.length ?? 0 },
                'Updated user profile dialectically',
            )
        }
        catch (err) {
            log.warn({ err, chatIdentityId: params.chatIdentityId }, 'updateProfileDialectically failed (non-blocking)')
        }
    },

    async concludeAboutUser(params: {
        chatIdentityId: string
        projectId: string
        platformId: string
        question: string
    }): Promise<string> {
        const { chatIdentityId, projectId, platformId, question } = params

        try {
            const record = await profileRepo().findOneBy({
                chatIdentityId,
                projectId,
            })

            const profile = record?.profile as UserProfile | undefined
            const profileText = profile && Object.keys(profile).length > 0
                ? JSON.stringify(profile, null, 2)
                : 'No profile data available yet.'

            const config = await agentLLMProvider(log).resolveConfig({
                platformId,
                aiProvider: 'anthropic',
                modelName: 'claude-haiku-4-5-20251001',
                temperature: 0.3,
                maxTokens: 512,
                maxSteps: 1,
            })
            const model = agentLLMProvider(log).buildModel(config)

            const result = await generateText({
                model,
                system: `You are analyzing a user profile to answer a specific question. Be concise and factual. If the profile lacks information to answer, say so.

User profile:
${profileText}`,
                messages: [{ role: 'user', content: question }],
                maxOutputTokens: 512,
            })

            return result.text.trim() || 'Unable to draw conclusions from available profile data.'
        }
        catch (err) {
            log.warn({ err, chatIdentityId }, 'concludeAboutUser failed, returning fallback')
            return 'Unable to draw conclusions from available profile data.'
        }
    },
})

function buildDialecticPrompt(existingProfile: UserProfile, conversationText: string): string {
    const profileJson = Object.keys(existingProfile).length > 0
        ? JSON.stringify(existingProfile, null, 2)
        : '{}'

    return `You are analyzing a conversation to update a user profile using dialectic reasoning.

Current profile:
${profileJson}

Recent conversation:
${conversationText}

Analyze the conversation for signals about the user's:
- Communication style (formal/casual, verbose/terse, technical level)
- Expertise areas
- Preferences and working style
- Goals and priorities
- Personality traits
- Context needs (what kind of context they typically need)

For each new observation:
1. If it CONTRADICTS an existing profile element, create a dialectic entry:
   - thesis: what the profile previously said
   - antithesis: what this conversation suggests
   - synthesis: a nuanced reconciliation that captures both truths
   Example: thesis="Prefers brief answers", antithesis="Asked for detailed explanation", synthesis="Prefers brief answers for routine tasks but detailed explanations for unfamiliar topics"

2. If it's NEW information not in the profile, add it to the appropriate section.

3. If it CONFIRMS existing info, no change needed — keep the existing value.

Return ONLY the updated profile as JSON matching this schema:
{
  "communicationStyle": "string or null",
  "expertiseAreas": ["string array"],
  "preferences": ["string array"],
  "goals": ["string array"],
  "personalityTraits": ["string array"],
  "contextNeeds": "string or null",
  "dialecticHistory": [
    // ONLY include NEW dialectic entries from THIS conversation
    {"thesis": "...", "antithesis": "...", "synthesis": "...", "timestamp": "${new Date().toISOString()}", "source": "session"}
  ]
}

If nothing in the conversation reveals new user signals, return the existing profile unchanged (with empty dialecticHistory array).
Return JSON only — no markdown, no explanation.`
}
