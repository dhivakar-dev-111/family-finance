import {
  collection,
  deleteField,
  getDocs,
  query,
  where,
  writeBatch,
} from 'firebase/firestore'
import { db } from './firebase'

const legacyScopeValues = ['SHARED', 'PERSONAL']
const batchSize = 450

export async function removeLegacyScopeFields(loggedByEmail: string, activeWorkspaceId: string): Promise<void> {
  await removeScopeFromCollection(activeWorkspaceId, 'transactions', loggedByEmail)
  await removeScopeFromCollection(activeWorkspaceId, 'recurring_templates')
}

async function removeScopeFromCollection(
  activeWorkspaceId: string,
  collectionName: string,
  loggedByEmail?: string,
): Promise<void> {
  const records = await getDocs(loggedByEmail
    ? query(collection(db, 'workspaces', activeWorkspaceId, collectionName), where('loggedByEmail', '==', loggedByEmail))
    : query(
      collection(db, 'workspaces', activeWorkspaceId, collectionName),
      where('scope', 'in', legacyScopeValues),
    ))
  const legacyRecords = records.docs.filter((record) =>
    legacyScopeValues.includes(record.get('scope')),
  )

  for (let start = 0; start < legacyRecords.length; start += batchSize) {
    const batch = writeBatch(db)
    for (const record of legacyRecords.slice(start, start + batchSize)) {
      batch.update(record.ref, { scope: deleteField() })
    }
    await batch.commit()
  }
}
