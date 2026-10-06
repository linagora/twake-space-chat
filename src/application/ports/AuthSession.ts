/** What the adapters need from the signed-in session (twake-react-app §8). */
export interface AuthSession {
  /** Value of the `Authorization` header, null when signed out. */
  getAuthorizationHeader(): Promise<string | null>
  /**
   * Called when the server answers 401. Resolves true when the credentials
   * were renewed and the request can be retried once, false when the user
   * was sent back to sign in.
   */
  onUnauthorized(): Promise<boolean>
}
