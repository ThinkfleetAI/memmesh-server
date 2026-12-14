import { ProjectResourceType, securityAccess } from '@activepieces/server-shared'
import { PrincipalType } from '@activepieces/shared'
import { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox'

export const gitRepoModule: FastifyPluginAsyncTypebox = async (app) => {
    await app.register(gitRepoController, { prefix: '/v1/git-repos' })
}

const gitRepoController: FastifyPluginAsyncTypebox = async (app) => {
    app.get('/', {
        config: {
            security: securityAccess.project(
                [PrincipalType.USER],
                undefined,
                { type: ProjectResourceType.QUERY },
            ),
        },
    }, async () => {
        return { data: [], next: null, previous: null }
    })
}
