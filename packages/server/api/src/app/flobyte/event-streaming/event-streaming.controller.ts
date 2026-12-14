import {
    CreateFloByteEventDestinationRequest,
    FloByteEventDestination,
    ListFloByteEventDestinationsRequest,
    TestFloByteEventDestinationRequest,
    UpdateFloByteEventDestinationRequest,
} from '@activepieces/shared'
import { securityAccess } from '@activepieces/server-shared'
import { PrincipalType, SeekPage } from '@activepieces/shared'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'
import { StatusCodes } from 'http-status-codes'
import { platformMustHaveFeatureEnabled } from '../flobyte-authorization'
import { floByteEventStreamingService } from './event-streaming.service'

export const floByteEventStreamingController: FastifyPluginAsyncTypebox = async (app) => {
    app.addHook('preHandler', platformMustHaveFeatureEnabled((platform) => platform.plan.eventStreamingEnabled))

    app.post('/', CreateRequest, async (req) => {
        return floByteEventStreamingService.create({
            platformId: req.principal.platform.id,
            url: req.body.url,
            events: req.body.events,
        })
    })

    app.patch('/:id', UpdateRequest, async (req) => {
        return floByteEventStreamingService.update({
            id: req.params.id,
            platformId: req.principal.platform.id,
            url: req.body.url,
            events: req.body.events,
        })
    })

    app.get('/', ListRequest, async (req) => {
        return floByteEventStreamingService.list({
            platformId: req.principal.platform.id,
            cursorRequest: req.query.cursor ?? null,
            limit: req.query.limit ?? 10,
        })
    })

    app.delete('/:id', DeleteRequest, async (req, res) => {
        await floByteEventStreamingService.delete({
            id: req.params.id,
            platformId: req.principal.platform.id,
        })
        return res.status(StatusCodes.OK).send()
    })

    app.post('/test', TestRequest, async (req) => {
        await floByteEventStreamingService.test({ url: req.body.url })
        return { success: true }
    })
}

const adminAccess = {
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER, PrincipalType.SERVICE]),
    },
}

const CreateRequest = {
    ...adminAccess,
    schema: {
        body: CreateFloByteEventDestinationRequest,
    },
}

const UpdateRequest = {
    ...adminAccess,
    schema: {
        body: UpdateFloByteEventDestinationRequest,
        params: Type.Object({ id: Type.String() }),
    },
}

const ListRequest = {
    ...adminAccess,
    schema: {
        querystring: ListFloByteEventDestinationsRequest,
        response: {
            [StatusCodes.OK]: SeekPage(FloByteEventDestination),
        },
    },
}

const DeleteRequest = {
    ...adminAccess,
    schema: {
        params: Type.Object({ id: Type.String() }),
    },
}

const TestRequest = {
    ...adminAccess,
    schema: {
        body: TestFloByteEventDestinationRequest,
    },
}
