export class LagoApiError extends Error {
    constructor(
        public readonly status: number,
        public readonly code: string,
        message: string,
        public readonly details?: unknown,
    ) {
        super(`Lago ${status} ${code}: ${message}`)
        this.name = 'LagoApiError'
    }
}

export class LagoNotFoundError extends LagoApiError {
    constructor(resource: string, identifier: string) {
        super(404, 'not_found', `${resource} not found: ${identifier}`)
        this.name = 'LagoNotFoundError'
    }
}

export class LagoConfigError extends Error {
    constructor(message: string) {
        super(`Lago client misconfigured: ${message}`)
        this.name = 'LagoConfigError'
    }
}
