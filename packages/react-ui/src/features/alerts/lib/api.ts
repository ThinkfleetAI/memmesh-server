import { api } from '@/lib/api'
import {
    Alert,
    CreateAlertParams,
    ListAlertsParams,
    SeekPage,
} from '@activepieces/shared'

const ALERTS_PATH = '/v1/alerts'

export const alertsApi = {
    create(body: CreateAlertParams): Promise<Alert> {
        return api.post<Alert>(ALERTS_PATH, body)
    },

    list(query: ListAlertsParams): Promise<SeekPage<Alert>> {
        return api.get<SeekPage<Alert>>(ALERTS_PATH, query)
    },

    delete(id: string): Promise<void> {
        return api.delete<void>(`${ALERTS_PATH}/${id}`)
    },
}
