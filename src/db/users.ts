import { and, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { ledgerEntries, users } from './schema.ts';

export async function getOrCreateUser(uid: string, email: string) {
  try {
    const result = await db
      .insert(users)
      .values({ uid, email })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email },
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getLedgerEntriesForFirebaseUid(uid: string) {
  try {
    return await db
      .select({
        id: ledgerEntries.id,
        recordType: ledgerEntries.recordType,
        referenceCode: ledgerEntries.referenceCode,
        content: ledgerEntries.content,
        date: ledgerEntries.date,
        createdAt: ledgerEntries.createdAt,
      })
      .from(ledgerEntries)
      .innerJoin(users, eq(ledgerEntries.userId, users.id))
      .where(eq(users.uid, uid))
      .orderBy(desc(ledgerEntries.createdAt));
  } catch (error) {
    console.error('Database query failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function createLedgerEntryForFirebaseUid(
  uid: string,
  email: string,
  input: {
    recordType: string;
    referenceCode: string;
    content: string;
    date: string;
  }
) {
  try {
    const user = await getOrCreateUser(uid, email);
    const [created] = await db
      .insert(ledgerEntries)
      .values({
        userId: user.id,
        recordType: input.recordType,
        referenceCode: input.referenceCode,
        content: input.content,
        date: input.date,
      })
      .returning({
        id: ledgerEntries.id,
        recordType: ledgerEntries.recordType,
        referenceCode: ledgerEntries.referenceCode,
        content: ledgerEntries.content,
        date: ledgerEntries.date,
        createdAt: ledgerEntries.createdAt,
      });
    return created;
  } catch (error) {
    console.error('Database insert failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function deleteLedgerEntryForFirebaseUid(uid: string, entryId: number) {
  try {
    const user = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);
    if (user.length === 0) {
      return false;
    }
    const deleted = await db
      .delete(ledgerEntries)
      .where(and(eq(ledgerEntries.id, entryId), eq(ledgerEntries.userId, user[0].id)))
      .returning({ id: ledgerEntries.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Database delete failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}
