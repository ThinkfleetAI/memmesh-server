import { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox'
import { federatedAuthnController } from './federated-authn-controller'
import { samlAuthnController } from './saml-authn-controller'
import { cognitoAdminController } from './cognito-admin-controller'

export const federatedAuthnModule: FastifyPluginAsyncTypebox = async (app) => {
    await app.register(federatedAuthnController, {
        prefix: '/v1/authn/federated',
    })
    await app.register(samlAuthnController, {
        prefix: '/v1/authn/saml',
    })
    await app.register(cognitoAdminController, {
        prefix: '/v1/authn/cognito-admin',
    })
}
