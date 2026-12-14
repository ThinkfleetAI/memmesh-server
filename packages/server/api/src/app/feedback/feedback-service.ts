import { Readable } from 'stream'
import { AppSystemProp, environmentVariables } from '@activepieces/server-shared'
import { apId, FeedbackType, isNil, SubmitFeedbackRequest, SubmitFeedbackResponse } from '@activepieces/shared'
import { S3, S3ClientConfig } from '@aws-sdk/client-s3'
import { FastifyBaseLogger } from 'fastify'
import { system } from '../helper/system/system'

const GITHUB_API_BASE = 'https://api.github.com'
const MAX_ATTACHMENTS = 5

export const feedbackService = (log: FastifyBaseLogger) => ({

    async submit(params: {
        request: SubmitFeedbackRequest
        userEmail: string
        platformId: string
    }): Promise<SubmitFeedbackResponse> {
        const { request, userEmail, platformId } = params
        const token = environmentVariables.getEnvironment(AppSystemProp.GITHUB_FEEDBACK_TOKEN)
        const repo = environmentVariables.getEnvironment(AppSystemProp.GITHUB_FEEDBACK_REPO) ?? 'rrader26/flobyteAI'

        if (isNil(token)) {
            throw new Error('GitHub feedback token is not configured')
        }

        const [owner, repoName] = repo.split('/')
        const labels = request.type === FeedbackType.BUG ? ['bug'] : ['feature-request']

        const allImages = [
            ...(request.screenshot ? [request.screenshot] : []),
            ...(request.attachments ?? []),
        ].slice(0, MAX_ATTACHMENTS)

        const imageUrls = await uploadImagesToS3({ images: allImages, log })

        const body = buildIssueBody(request, userEmail, platformId, imageUrls)

        const response = await fetch(
            `${GITHUB_API_BASE}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}/issues`,
            {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Accept': 'application/vnd.github+json',
                    'X-GitHub-Api-Version': '2022-11-28',
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    title: `[${request.type === FeedbackType.BUG ? 'Bug' : 'Feature'}] ${request.title}`,
                    body,
                    labels,
                }),
            },
        )

        if (!response.ok) {
            const errorText = await response.text()
            log.error({ status: response.status, errorText }, 'Failed to create GitHub issue')
            throw new Error(`GitHub API error (${response.status}): ${errorText}`)
        }

        const issue = await response.json() as { html_url: string, number: number, id: number }

        log.info({ issueNumber: issue.number, type: request.type, attachmentCount: imageUrls.length }, 'Created feedback GitHub issue')

        return {
            issueUrl: issue.html_url,
            issueNumber: issue.number,
        }
    },
})

function buildIssueBody(request: SubmitFeedbackRequest, userEmail: string, platformId: string, imageUrls: string[]): string {
    const typeEmoji = request.type === FeedbackType.BUG ? '🐛' : '✨'
    const sections = [
        `## ${typeEmoji} ${request.type === FeedbackType.BUG ? 'Bug Report' : 'Feature Request'}`,
        '',
        request.description || '_No description provided_',
    ]

    if (imageUrls.length > 0) {
        sections.push('', '### Attachments')
        for (const url of imageUrls) {
            sections.push(`![attachment](${url})`)
        }
    }

    sections.push(
        '',
        '---',
        '### Metadata',
        `- **Submitted by:** ${userEmail}`,
        `- **Platform ID:** ${platformId}`,
        `- **Page URL:** ${request.currentUrl}`,
        `- **User Agent:** ${request.userAgent}`,
        `- **Submitted at:** ${new Date().toISOString()}`,
    )

    return sections.join('\n')
}

async function uploadImagesToS3(params: { images: string[], log: FastifyBaseLogger }): Promise<string[]> {
    const { images, log } = params
    if (images.length === 0) return []

    const bucket = system.get<string>(AppSystemProp.S3_BUCKET)
    if (isNil(bucket)) {
        log.warn('S3_BUCKET not configured; skipping feedback image upload')
        return []
    }

    const client = getS3Client()
    const region = system.get<string>(AppSystemProp.S3_REGION)
    const endpoint = system.get<string>(AppSystemProp.S3_ENDPOINT)

    const results: string[] = []
    for (const image of images) {
        try {
            const match = image.match(/^data:(image\/(png|jpe?g|gif|webp));base64,(.+)$/)
            if (!match) {
                log.warn('Skipping feedback attachment: not a supported image data URL')
                continue
            }
            const contentType = match[1]
            const ext = contentType.split('/')[1].replace('jpeg', 'jpg')
            const buffer = Buffer.from(match[3], 'base64')
            const key = `feedback/${new Date().toISOString().slice(0, 10)}/${apId()}.${ext}`

            await client.putObject({
                Bucket: bucket,
                Key: key,
                Body: Readable.from(buffer),
                ContentLength: buffer.length,
                ContentType: contentType,
                ACL: 'public-read',
            })

            results.push(buildPublicUrl({ bucket, key, endpoint, region }))
        }
        catch (err) {
            log.warn({ err }, 'Failed to upload feedback attachment to S3')
        }
    }
    return results
}

function buildPublicUrl(params: { bucket: string, key: string, endpoint?: string, region?: string }): string {
    const { bucket, key, endpoint, region } = params
    if (endpoint) {
        const base = endpoint.replace(/\/$/, '')
        return `${base}/${bucket}/${encodeURI(key)}`
    }
    const r = region ?? 'us-east-1'
    return `https://${bucket}.s3.${r}.amazonaws.com/${encodeURI(key)}`
}

const getS3Client = () => {
    const useIRSA = system.getBoolean(AppSystemProp.S3_USE_IRSA)
    const region = system.get<string>(AppSystemProp.S3_REGION)
    const endpoint = system.get<string>(AppSystemProp.S3_ENDPOINT)
    const options: S3ClientConfig = {
        region,
        forcePathStyle: endpoint ? true : undefined,
        endpoint,
    }
    if (!useIRSA) {
        const accessKeyId = system.getOrThrow<string>(AppSystemProp.S3_ACCESS_KEY_ID)
        const secretAccessKey = system.getOrThrow<string>(AppSystemProp.S3_SECRET_ACCESS_KEY)
        options.credentials = {
            accessKeyId,
            secretAccessKey,
        }
    }
    return new S3(options)
}
