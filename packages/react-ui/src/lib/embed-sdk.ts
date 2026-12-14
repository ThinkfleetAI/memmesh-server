/**
 * PostMessage protocol types for embedding FloByte in an iframe.
 *
 * Client events: embedded app -> parent window
 * Vendor events: parent window -> embedded app
 */

export enum ActivepiecesClientEventName {
    CLIENT_INIT = 'CLIENT_INIT',
    CLIENT_ROUTE_CHANGED = 'CLIENT_ROUTE_CHANGED',
    CLIENT_NEW_CONNECTION_DIALOG_CLOSED = 'CLIENT_NEW_CONNECTION_DIALOG_CLOSED',
    CLIENT_SHOW_CONNECTION_IFRAME = 'CLIENT_SHOW_CONNECTION_IFRAME',
    CLIENT_CONNECTION_NAME_IS_INVALID = 'CLIENT_CONNECTION_NAME_IS_INVALID',
    CLIENT_AUTHENTICATION_SUCCESS = 'CLIENT_AUTHENTICATION_SUCCESS',
    CLIENT_AUTHENTICATION_FAILED = 'CLIENT_AUTHENTICATION_FAILED',
    CLIENT_CONFIGURATION_FINISHED = 'CLIENT_CONFIGURATION_FINISHED',
    CLIENT_CONNECTION_PIECE_NOT_FOUND = 'CLIENT_CONNECTION_PIECE_NOT_FOUND',
    CLIENT_BUILDER_HOME_BUTTON_CLICKED = 'CLIENT_BUILDER_HOME_BUTTON_CLICKED',
}

export enum ActivepiecesVendorEventName {
    VENDOR_INIT = 'VENDOR_INIT',
    VENDOR_ROUTE_CHANGED = 'VENDOR_ROUTE_CHANGED',
}

/* ---- Client event payloads ---- */

export interface ActivepiecesClientInit {
    type: ActivepiecesClientEventName.CLIENT_INIT
    data: Record<string, never>
}

export interface ActivepiecesClientAuthenticationSuccess {
    type: ActivepiecesClientEventName.CLIENT_AUTHENTICATION_SUCCESS
    data: Record<string, never>
}

export interface ActivepiecesClientAuthenticationFailed {
    type: ActivepiecesClientEventName.CLIENT_AUTHENTICATION_FAILED
    data: unknown
}

export interface ActivepiecesClientConfigurationFinished {
    type: ActivepiecesClientEventName.CLIENT_CONFIGURATION_FINISHED
    data: Record<string, never>
}

export interface ActivepiecesClientShowConnectionIframe {
    type: ActivepiecesClientEventName.CLIENT_SHOW_CONNECTION_IFRAME
    data: Record<string, never>
}

export interface ActivepiecesClientConnectionNameIsInvalid {
    type: ActivepiecesClientEventName.CLIENT_CONNECTION_NAME_IS_INVALID
    data: { error: string }
}

export interface ActivepiecesClientConnectionPieceNotFound {
    type: ActivepiecesClientEventName.CLIENT_CONNECTION_PIECE_NOT_FOUND
    data: { error: string }
}

export interface ActivepiecesNewConnectionDialogClosed {
    type: ActivepiecesClientEventName.CLIENT_NEW_CONNECTION_DIALOG_CLOSED
    data: { connection?: { id: string; name: string } }
}

/* ---- Vendor event payloads ---- */

export interface ActivepiecesVendorInit {
    type: ActivepiecesVendorEventName.VENDOR_INIT
    data: {
        jwtToken: string
        hideSidebar: boolean
        disableNavigationInBuilder: boolean | 'keep_home_button_only'
        hideFlowNameInBuilder?: boolean
        hideFolders?: boolean
        sdkVersion?: string
        initialRoute?: string
        fontUrl?: string
        fontFamily?: string
        hideExportAndImportFlow?: boolean
        hideDuplicateFlow?: boolean
        homeButtonIcon?: 'back' | 'logo'
        emitHomeButtonClickedEvent?: boolean
        locale?: string
        mode?: 'light' | 'dark'
        hideFlowsPageNavbar?: boolean
        hidePageHeader?: boolean
    }
}

export interface ActivepiecesVendorRouteChanged {
    type: ActivepiecesVendorEventName.VENDOR_ROUTE_CHANGED
    data: { vendorRoute: string }
}

/* ---- Query parameters for connection dialogs ---- */

export const NEW_CONNECTION_QUERY_PARAMS = {
    name: 'pieceName',
    connectionName: 'connectionName',
    randomId: 'randomId',
} as const
