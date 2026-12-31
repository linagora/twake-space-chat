export interface SignInCode {
  value: string
  askedAt: number
}

export interface TeamsTenant {
  // The person in this organization; null when Teams did not say who it is
  account: string | null
  isServed: boolean
  signInCode: SignInCode | null
}
