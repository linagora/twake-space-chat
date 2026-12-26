export interface TeamsPusherKey {
  appId: string
  pushkey: string
}

export interface TeamsPusher extends TeamsPusherKey {
  data: { url: string }
}
