import {encodePathSegment, LagoHttp } from './lago-http'
import { CreateWalletRequest, LagoWallet, WalletTopUpRequest } from './types'

export const walletsService = (http: LagoHttp) => ({
    async create(req: CreateWalletRequest): Promise<LagoWallet> {
        const res = await http.post<{ wallet: LagoWallet }>(
            '/wallets', { wallet: req },
        )
        return res.wallet
    },

    async findById(walletId: string): Promise<LagoWallet | null> {
        const res = await http.getOrNull<{ wallet: LagoWallet }>(
            `/wallets/${encodePathSegment(walletId)}`,
        )
        return res?.wallet ?? null
    },

    async listByCustomer(externalCustomerId: string): Promise<LagoWallet[]> {
        const res = await http.get<{ wallets: LagoWallet[] }>(
            `/wallets?external_customer_id=${encodePathSegment(externalCustomerId)}`,
        )
        return res.wallets
    },

    async findByCustomerAndName(externalCustomerId: string, name: string): Promise<LagoWallet | null> {
        const wallets = await this.listByCustomer(externalCustomerId)
        return wallets.find((w) => w.name === name) ?? null
    },

    /**
     * Add credits to an existing wallet. Use this for one-time top-up
     * purchases. Recurring auto-top-up is configured via the wallet's
     * `recurring_transaction_rules` on creation.
     */
    async topUp(req: WalletTopUpRequest): Promise<void> {
        await http.post('/wallet_transactions', { wallet_transaction: req })
    },

    async terminate(walletId: string): Promise<void> {
        await http.delete(`/wallets/${encodePathSegment(walletId)}`)
    },
})

export type WalletsService = ReturnType<typeof walletsService>
