import { type TeamsPusher, type TeamsPusherKey } from '@/domain/teamsPusher'

export interface TeamsPairing {
  pair(): Promise<TeamsPusher>
}

export interface KeptTeamsPusher {
  read(): TeamsPusherKey | null
  write(key: TeamsPusherKey): void
}
