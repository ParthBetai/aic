import type { PoolClient } from "pg";

/** An empty phone number means there is none, so the old one goes. */
export async function savePhone(client: PoolClient, personId: string, phone: string): Promise<void> {
  if (phone) {
    await client.query(
      `INSERT INTO contact_phones (person_id, phone) VALUES ($1, $2) ON CONFLICT (person_id) DO UPDATE SET phone = EXCLUDED.phone`,
      [personId, phone]
    );
  } else {
    await client.query(`DELETE FROM contact_phones WHERE person_id = $1`, [personId]);
  }
}
