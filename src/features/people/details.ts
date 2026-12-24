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

/** The invitation still holds the address it was sent to. That must be erased with the account, so it follows the change. */
export async function saveEmail(client: PoolClient, personId: string, email: string): Promise<void> {
  await client.query(
    `UPDATE invitations SET email_normalized = $2
     WHERE email_normalized = (SELECT email_normalized FROM contact_emails WHERE person_id = $1)`,
    [personId, email]
  );
  await client.query(
    `UPDATE contact_emails SET email = $2, email_normalized = $2 WHERE person_id = $1 AND email_normalized <> $2`,
    [personId, email]
  );
}
