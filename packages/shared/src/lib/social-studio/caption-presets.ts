import type {
    CaptionSegment,
    CaptionStyles,
} from './editor-document'

/**
 * Caption preset library. Same dual-renderer pattern as
 * animation-presets — pure-function styles that work in browser
 * <Player> AND Lambda, no external libs, no React state.
 *
 * Each preset takes the current segment + the local frame within
 * the clip and returns:
 *   - `containerStyle` — applied to the caption clip's layout
 *     wrapper (background, padding, border-radius, etc.)
 *   - `displayText` — the text to render. Typewriter trims
 *     character-by-character; highlighted-word slices word-by-
 *     word; clean + boxed return the whole segment unchanged.
 *
 * Word-level timing isn't in the segment schema yet (the segment
 * has start/end frames only). The "highlighted-word" preset
 * synthesizes timing by splitting the segment duration evenly
 * across words — good enough for SMB calling-out-keywords use
 * cases. Real word-by-word timing comes from the auto-caption
 * generator (next PR) and surfaces here when the segment
 * eventually gains a `words[]` field.
 */

// Inline minimal CSS-properties shape so this module doesn't need
// React types — same pattern as animation-presets.ts.
type CSSProperties = Record<string, string | number | undefined>

export type CaptionPresetRendering = {
    containerStyle: CSSProperties
    displayText: string
    /** Optional inline highlight style applied to the trailing
     *  visible word. Used by 'highlighted-word'. */
    highlightedWord?: { word: string, style: CSSProperties }
}

/**
 * Find the segment active at `localFrame`, or null if we're in a
 * gap between segments. Local frame = frame within the clip's
 * Sequence (0 = clip start). Segment start/end frames are also
 * clip-relative.
 */
export function activeCaptionSegment(
    segments: CaptionSegment[],
    localFrame: number,
): CaptionSegment | null {
    for (const seg of segments) {
        if (localFrame >= seg.startFrame && localFrame < seg.endFrame) {
            return seg
        }
    }
    return null
}

export function renderCaption(params: {
    segment: CaptionSegment
    styles: CaptionStyles
    localFrame: number
}): CaptionPresetRendering {
    const { segment, styles, localFrame } = params
    const segmentDuration = Math.max(1, segment.endFrame - segment.startFrame)
    const localProgress = Math.max(
        0,
        Math.min(1, (localFrame - segment.startFrame) / segmentDuration),
    )

    const baseFontSize = `${styles.fontSize}vh`
    const baseColor = styles.color

    switch (styles.preset) {
        case 'clean':
            return {
                containerStyle: {
                    fontFamily: styles.fontFamily,
                    fontWeight: 700,
                    fontSize: baseFontSize,
                    color: baseColor,
                    textAlign: 'center',
                    textShadow: '0 2px 8px rgba(0,0,0,0.7)',
                },
                displayText: segment.text,
            }

        case 'boxed':
            return {
                containerStyle: {
                    fontFamily: styles.fontFamily,
                    fontWeight: 600,
                    fontSize: baseFontSize,
                    color: baseColor,
                    textAlign: 'center',
                    backgroundColor: styles.backgroundColor ?? 'rgba(0,0,0,0.7)',
                    padding: '0.6em 1em',
                    borderRadius: '0.4em',
                    display: 'inline-block',
                },
                displayText: segment.text,
            }

        case 'highlighted-word': {
            // Synthesize per-word timing by splitting segment
            // duration evenly across words. The trailing word
            // gets a highlight tint until the next word becomes
            // active. Real word-level timing arrives from auto-
            // caption later via segment.words[].
            const words = segment.text.split(/\s+/).filter((w) => w.length > 0)
            if (words.length === 0) {
                return {
                    containerStyle: { display: 'none' },
                    displayText: '',
                }
            }
            const wordIdx = Math.min(
                words.length - 1,
                Math.floor(localProgress * words.length),
            )
            const visibleWords = words.slice(0, wordIdx + 1).join(' ')
            const trailing = words[wordIdx]
            return {
                containerStyle: {
                    fontFamily: styles.fontFamily,
                    fontWeight: 700,
                    fontSize: baseFontSize,
                    color: baseColor,
                    textAlign: 'center',
                    textShadow: '0 2px 8px rgba(0,0,0,0.7)',
                },
                displayText: visibleWords,
                highlightedWord: {
                    word: trailing,
                    style: {
                        backgroundColor: styles.backgroundColor ?? '#FBBF24',
                        color: '#1F2937',
                        padding: '0 0.3em',
                        borderRadius: '0.25em',
                    },
                },
            }
        }

        case 'typewriter': {
            const chars = segment.text.length
            const visible = Math.max(1, Math.floor(localProgress * chars))
            return {
                containerStyle: {
                    fontFamily: styles.fontFamily,
                    fontWeight: 700,
                    fontSize: baseFontSize,
                    color: baseColor,
                    textAlign: 'center',
                    textShadow: '0 2px 8px rgba(0,0,0,0.7)',
                    fontVariantNumeric: 'tabular-nums',
                },
                displayText: segment.text.slice(0, visible),
            }
        }

        default: {
            const _exhaustive: never = styles.preset
            return {
                containerStyle: {},
                displayText: segment.text,
            }
            void _exhaustive
        }
    }
}

/**
 * Sensible default styles for a fresh caption clip. Used by
 * the auto-caption generator + asset-browser's "Add captions"
 * button.
 */
export const DEFAULT_CAPTION_STYLES: CaptionStyles = {
    fontFamily: 'Inter',
    fontSize: 5,
    color: '#FFFFFF',
    backgroundColor: null,
    preset: 'boxed',
}
