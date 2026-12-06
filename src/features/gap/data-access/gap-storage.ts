import { createMMKV } from 'react-native-mmkv'

/** Separate from the template's cluster storage so GapWatch data can be cleared on its own. */
export const gapStorage = createMMKV({ id: 'gapwatch' })
