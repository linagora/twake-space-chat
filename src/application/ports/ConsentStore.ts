export interface ConsentStore {
  read(): Promise<boolean | null>
  write(isGranted: boolean): Promise<void>
}
