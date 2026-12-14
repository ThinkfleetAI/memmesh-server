/**
 * Platform appearance/theming helper.
 * Returns null in the open-source edition (no custom themes).
 */
export const appearanceHelper = {
    async getTheme(_opts: { platformId: string | null }): Promise<unknown> {
        return null
    },
}
