import { clearStagedFiles } from '@/ui/stagedFilesStore'

// The waiting files live outside React, for the life of the page: each test
// starts from an empty one
afterEach(clearStagedFiles)
