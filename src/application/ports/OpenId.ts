/** The answer of `POST /_matrix/client/v3/user/{userId}/openid/request_token`. */
export interface OpenIdToken {
  access_token: string
  expires_in: number
  matrix_server_name: string
}
