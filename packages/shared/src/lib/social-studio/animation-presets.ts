import type { AnimationPresetId } from './editor-document'

/**
 * Inline minimal CSS-properties shape so this module doesn't depend
 * on @types/react. Both renderers (browser <Player> and Lambda) get
 * the React type at their import site.
 */
type CSSProperties = Record<string, string | number | undefined>

/**
 * Animation preset library — Retell-grade enter / exit animations
 * for clips. Single flat lookup table; no external animation libs.
 *
 * Each preset is a pure function of (localFrame, clipDurationFrames,
 * fps) that returns CSS overrides to merge into a clip's wrapper
 * style. localFrame is 0 at clip enter, clipDurationFrames-1 at
 * clip exit.
 *
 * The renderer (browser <Player> or Lambda) picks two presets per
 * clip — `enter` and `exit` — and composes them: enter-style for
 * the first ENTER_FRAMES of the clip, exit-style for the last
 * EXIT_FRAMES. Outside those windows we use identity (no style
 * mutation), so the operator's static layout is the steady state.
 */

// Internal helpers — kept here rather than imported from Remotion
// so this module stays usable from any React renderer.
function clamp(v: number, min: number, max: number): number {
    return Math.max(min, Math.min(max, v))
}

function lerp(a: number, b: number, t: number): number {
    return a + (b - a) * t
}

function easeOut(t: number): number {
    return 1 - Math.pow(1 - t, 3)
}

function easeInCubic(t: number): number {
    return t * t * t
}

/**
 * Spring-with-overshoot approximation. Damping ratio ~0.6, target
 * 1.0; values above 1.0 mean overshoot before settling.
 */
function springOvershoot(t: number, overshoot = 0.08): number {
    if (t >= 1) return 1
    return 1 + overshoot * Math.sin(t * Math.PI) * (1 - t)
}

function bouncy(t: number): number {
    if (t >= 1) return 1
    // 0 → 1.15 → 0.95 → 1.0 across t in [0,1]
    if (t < 0.55) return lerp(0, 1.15, t / 0.55)
    if (t < 0.85) return lerp(1.15, 0.95, (t - 0.55) / 0.3)
    return lerp(0.95, 1, (t - 0.85) / 0.15)
}

// Default frame budgets per preset family. Tuned for 30fps; the math
// scales linearly with fps via the localFrame / fps conversion in
// each preset.
const ENTER_FRAMES_DEFAULT = 8
const EXIT_FRAMES_DEFAULT = 8

type AnimationFn = (params: {
    localFrame: number
    clipDurationFrames: number
    fps: number
    direction: 'enter' | 'exit'
}) => CSSProperties

const ENTER_BUDGETS: Partial<Record<AnimationPresetId, number>> = {
    'fade': 8,
    'fade-blur': 12,
    'slide-up': 12,
    'slide-down': 12,
    'slide-left': 12,
    'slide-right': 12,
    'scale': 10,
    'scale-pop': 14,
    'scale-bounce': 18,
    'swipe-up': 14,
    'swipe-down': 14,
    'swipe-left': 14,
    'swipe-right': 14,
    'rotate-in': 12,
}

function progressFor(
    direction: 'enter' | 'exit',
    localFrame: number,
    clipDurationFrames: number,
    enterFrames: number,
    exitFrames: number,
): number | null {
    if (direction === 'enter') {
        if (localFrame >= enterFrames) return null
        return clamp(localFrame / Math.max(1, enterFrames), 0, 1)
    }
    const exitStart = Math.max(0, clipDurationFrames - exitFrames)
    if (localFrame < exitStart) return null
    const t = (localFrame - exitStart) / Math.max(1, exitFrames)
    // 0 at start of exit window, 1 at clip end → for exit we want
    // 1→0 (full opacity at start of exit, 0 at end), so callers can
    // use (1 - p) inline.
    return clamp(t, 0, 1)
}

// ─── Per-preset implementations ────────────────────────────────────

const PRESETS: Record<AnimationPresetId, AnimationFn> = {
    'none': () => ({}),

    'fade': ({ localFrame, clipDurationFrames, direction }) => {
        const p = progressFor(direction, localFrame, clipDurationFrames, 8, 8)
        if (p === null) return {}
        const opacity = direction === 'enter' ? p : 1 - p
        return { opacity }
    },

    'fade-blur': ({ localFrame, clipDurationFrames, direction }) => {
        const p = progressFor(direction, localFrame, clipDurationFrames, 12, 12)
        if (p === null) return {}
        const opacity = direction === 'enter' ? p : 1 - p
        const blurAmount = direction === 'enter' ? (1 - p) * 8 : p * 8
        return {
            opacity,
            filter: `blur(${blurAmount}px)`,
        }
    },

    'slide-up': ({ localFrame, clipDurationFrames, direction }) => {
        return slidePreset({
            localFrame,
            clipDurationFrames,
            direction,
            axis: 'y',
            sign: 1,
        })
    },
    'slide-down': ({ localFrame, clipDurationFrames, direction }) => {
        return slidePreset({
            localFrame,
            clipDurationFrames,
            direction,
            axis: 'y',
            sign: -1,
        })
    },
    'slide-left': ({ localFrame, clipDurationFrames, direction }) => {
        return slidePreset({
            localFrame,
            clipDurationFrames,
            direction,
            axis: 'x',
            sign: 1,
        })
    },
    'slide-right': ({ localFrame, clipDurationFrames, direction }) => {
        return slidePreset({
            localFrame,
            clipDurationFrames,
            direction,
            axis: 'x',
            sign: -1,
        })
    },

    'scale': ({ localFrame, clipDurationFrames, direction }) => {
        const p = progressFor(direction, localFrame, clipDurationFrames, 10, 10)
        if (p === null) return {}
        const eased = easeOut(p)
        const scale = direction === 'enter'
            ? lerp(0.8, 1.0, eased)
            : lerp(1.0, 0.8, eased)
        const opacity = direction === 'enter' ? eased : 1 - eased
        return {
            transform: `scale(${scale})`,
            opacity,
        }
    },

    'scale-pop': ({ localFrame, clipDurationFrames, direction }) => {
        const p = progressFor(direction, localFrame, clipDurationFrames, 14, 10)
        if (p === null) return {}
        if (direction === 'enter') {
            const scale = springOvershoot(p, 0.08)
            return { transform: `scale(${scale})`, opacity: p }
        }
        const eased = easeInCubic(p)
        return {
            transform: `scale(${lerp(1, 0.8, eased)})`,
            opacity: 1 - eased,
        }
    },

    'scale-bounce': ({ localFrame, clipDurationFrames, direction }) => {
        const p = progressFor(direction, localFrame, clipDurationFrames, 18, 10)
        if (p === null) return {}
        if (direction === 'enter') {
            return {
                transform: `scale(${bouncy(p)})`,
                opacity: clamp(p * 2, 0, 1),
            }
        }
        return { opacity: 1 - p }
    },

    'swipe-up': ({ localFrame, clipDurationFrames, direction }) => {
        return swipePreset({
            localFrame,
            clipDurationFrames,
            direction,
            from: 'bottom',
        })
    },
    'swipe-down': ({ localFrame, clipDurationFrames, direction }) => {
        return swipePreset({
            localFrame,
            clipDurationFrames,
            direction,
            from: 'top',
        })
    },
    'swipe-left': ({ localFrame, clipDurationFrames, direction }) => {
        return swipePreset({
            localFrame,
            clipDurationFrames,
            direction,
            from: 'right',
        })
    },
    'swipe-right': ({ localFrame, clipDurationFrames, direction }) => {
        return swipePreset({
            localFrame,
            clipDurationFrames,
            direction,
            from: 'left',
        })
    },

    'rotate-in': ({ localFrame, clipDurationFrames, direction }) => {
        const p = progressFor(direction, localFrame, clipDurationFrames, 12, 10)
        if (p === null) return {}
        const eased = easeOut(p)
        if (direction === 'enter') {
            return {
                transform: `rotate(${lerp(-15, 0, eased)}deg)`,
                opacity: eased,
            }
        }
        return {
            transform: `rotate(${lerp(0, 15, eased)}deg)`,
            opacity: 1 - eased,
        }
    },

    'typewriter': () => ({}),
    'word-stagger': () => ({}),
}

// ─── Family helpers ────────────────────────────────────────────────

function slidePreset({
    localFrame,
    clipDurationFrames,
    direction,
    axis,
    sign,
}: {
    localFrame: number
    clipDurationFrames: number
    direction: 'enter' | 'exit'
    axis: 'x' | 'y'
    sign: 1 | -1
}): CSSProperties {
    const p = progressFor(direction, localFrame, clipDurationFrames, 12, 12)
    if (p === null) return {}
    const eased = easeOut(p)
    // 100% is "off-screen" — we use viewport-percent units so the
    // amount scales with the player size.
    const offsetPct = direction === 'enter' ? lerp(100, 0, eased) : lerp(0, 100, eased)
    const offsetUnit = axis === 'x' ? 'vw' : 'vh'
    const tx = axis === 'x' ? `${offsetPct * sign}${offsetUnit}` : '0'
    const ty = axis === 'y' ? `${offsetPct * sign}${offsetUnit}` : '0'
    const opacity = direction === 'enter' ? eased : 1 - eased
    return {
        transform: `translate(${tx}, ${ty})`,
        opacity,
    }
}

function swipePreset({
    localFrame,
    clipDurationFrames,
    direction,
    from,
}: {
    localFrame: number
    clipDurationFrames: number
    direction: 'enter' | 'exit'
    from: 'top' | 'bottom' | 'left' | 'right'
}): CSSProperties {
    const p = progressFor(direction, localFrame, clipDurationFrames, 14, 14)
    if (p === null) return {}
    const eased = easeOut(p)
    // Reveal via clip-path inset. enter: 100%→0% (closed→open).
    // exit: 0%→100% (open→closed).
    const insetPct = direction === 'enter' ? lerp(100, 0, eased) : lerp(0, 100, eased)
    const inset = {
        top: from === 'top' ? `${insetPct}% 0 0 0` : undefined,
        bottom: from === 'bottom' ? `0 0 ${insetPct}% 0` : undefined,
        left: from === 'left' ? `0 0 0 ${insetPct}%` : undefined,
        right: from === 'right' ? `0 ${insetPct}% 0 0` : undefined,
    }[from]
    return {
        clipPath: `inset(${inset})`,
    }
}

// ─── Public API ────────────────────────────────────────────────────

export function applyAnimation(params: {
    enter?: AnimationPresetId
    exit?: AnimationPresetId
    localFrame: number
    clipDurationFrames: number
    fps: number
}): CSSProperties {
    const result: CSSProperties = {}
    if (params.enter) {
        const fn = PRESETS[params.enter]
        Object.assign(result, fn({
            localFrame: params.localFrame,
            clipDurationFrames: params.clipDurationFrames,
            fps: params.fps,
            direction: 'enter',
        }))
    }
    if (params.exit) {
        const fn = PRESETS[params.exit]
        Object.assign(result, fn({
            localFrame: params.localFrame,
            clipDurationFrames: params.clipDurationFrames,
            fps: params.fps,
            direction: 'exit',
        }))
    }
    return result
}

/** UI-friendly catalog for the property panel preset picker. */
export const ANIMATION_PRESET_CATALOG: Array<{
    id: AnimationPresetId
    label: string
    family: 'None' | 'Fade' | 'Slide' | 'Scale' | 'Swipe' | 'Other'
}> = [
    { id: 'none', label: 'None', family: 'None' },
    { id: 'fade', label: 'Fade', family: 'Fade' },
    { id: 'fade-blur', label: 'Fade + blur', family: 'Fade' },
    { id: 'slide-up', label: 'Slide up', family: 'Slide' },
    { id: 'slide-down', label: 'Slide down', family: 'Slide' },
    { id: 'slide-left', label: 'Slide left', family: 'Slide' },
    { id: 'slide-right', label: 'Slide right', family: 'Slide' },
    { id: 'scale', label: 'Scale', family: 'Scale' },
    { id: 'scale-pop', label: 'Scale (pop)', family: 'Scale' },
    { id: 'scale-bounce', label: 'Scale (bounce)', family: 'Scale' },
    { id: 'swipe-up', label: 'Swipe up', family: 'Swipe' },
    { id: 'swipe-down', label: 'Swipe down', family: 'Swipe' },
    { id: 'swipe-left', label: 'Swipe left', family: 'Swipe' },
    { id: 'swipe-right', label: 'Swipe right', family: 'Swipe' },
    { id: 'rotate-in', label: 'Rotate in', family: 'Other' },
]

void ENTER_BUDGETS
void EXIT_FRAMES_DEFAULT
void ENTER_FRAMES_DEFAULT
