import { customersService, CustomersService } from './customers'
import { entitlementsService, EntitlementsService } from './entitlements'
import { eventsService, EventsService } from './events'
import { LagoHttp, LagoHttpConfig } from './lago-http'
import { plansService, PlansService } from './plans'
import { subscriptionsService, SubscriptionsService } from './subscriptions'
import { walletsService, WalletsService } from './wallets'

export type BillingClient = {
    customers: CustomersService
    subscriptions: SubscriptionsService
    plans: PlansService
    entitlements: EntitlementsService
    events: EventsService
    wallets: WalletsService
}

export function createBillingClient(config: LagoHttpConfig): BillingClient {
    const http = new LagoHttp(config)
    return {
        customers: customersService(http),
        subscriptions: subscriptionsService(http),
        plans: plansService(http),
        entitlements: entitlementsService(http),
        events: eventsService(http),
        wallets: walletsService(http),
    }
}
