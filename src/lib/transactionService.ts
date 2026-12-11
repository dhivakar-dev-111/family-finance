import { doc, updateDoc } from 'firebase/firestore'
import { db } from './firebase'

export async function updateTransactionCategoryAndNote(
  activeWorkspaceId: string,
  transactionId: string,
  categoryId: string,
  note: string,
): Promise<void> {
  await updateDoc(
    doc(db, 'workspaces', activeWorkspaceId, 'transactions', transactionId),
    { categoryId, note },
  )
}
