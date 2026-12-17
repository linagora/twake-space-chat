import { type SharedSettings } from '@/domain/twakeServices'

export interface UserSettings {
  fetchSettings(): Promise<SharedSettings>
}
