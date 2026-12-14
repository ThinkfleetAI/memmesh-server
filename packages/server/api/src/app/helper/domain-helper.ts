import { AppSystemProp, networkUtils, WorkerSystemProp } from '@activepieces/server-shared'
import { isNil } from '@activepieces/shared'
import { system } from './system/system'

type UrlOptions = {
    path?: string
    platformId?: string | null | undefined
}

type RequiredPathOptions = {
    path: string
    platformId?: string | null | undefined
}

type UrlResolver = {
    getPublicUrl(opts: UrlOptions): Promise<string>
}

function stripLeadingSlash(segment: string): string {
    return segment.startsWith('/') ? segment.substring(1) : segment
}

const builtInResolver: UrlResolver = {
    async getPublicUrl({ path }: UrlOptions): Promise<string> {
        const frontendBase = system.getOrThrow(WorkerSystemProp.FRONTEND_URL)
        return networkUtils.combineUrl(frontendBase, path ?? '')
    },
}

let activeResolver: UrlResolver = builtInResolver

export const domainHelper = {
    setHooks(resolver: UrlResolver): void {
        activeResolver = resolver
    },

    async getPublicUrl(opts: UrlOptions): Promise<string> {
        return activeResolver.getPublicUrl(opts)
    },

    async getPublicApiUrl({ path, platformId }: UrlOptions): Promise<string> {
        const apiPath = `/api/${stripLeadingSlash(path ?? '')}`
        return domainHelper.getPublicUrl({ path: apiPath, platformId })
    },

    async getInternalUrl({ path, platformId }: RequiredPathOptions): Promise<string> {
        const override = system.get(AppSystemProp.INTERNAL_URL)
        if (!isNil(override)) {
            return networkUtils.combineUrl(override, path ?? '')
        }
        return domainHelper.getPublicUrl({ path, platformId })
    },

    async getInternalApiUrl({ path, platformId }: RequiredPathOptions): Promise<string> {
        const apiPath = `/api/${stripLeadingSlash(path ?? '')}`
        return domainHelper.getInternalUrl({ path: apiPath, platformId })
    },

    async getApiUrlForWorker({ path, platformId }: UrlOptions): Promise<string> {
        if (system.isWorker()) {
            return networkUtils.combineUrl('http://127.0.0.1:3000', path ?? '')
        }
        return domainHelper.getInternalApiUrl({ path: path ?? '', platformId })
    },
}
