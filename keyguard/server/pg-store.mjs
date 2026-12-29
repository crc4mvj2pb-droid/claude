/** Coffres dans une base Postgres. `pool` : un pg.Pool ou équivalent. */
export function pgStore(pool) {
  const read = async (db, id) => { const { rows } = await db.query('SELECT data FROM vaults WHERE id = $1', [id]); return rows[0] ? JSON.parse(rows[0].data) : null; };
  return {
    load: id => read(pool, id),
    async exclusive(id, fn) {
      const c = await pool.connect(); let broken;
      try {
        await c.query('BEGIN');
        await c.query("SET LOCAL lock_timeout = '10s'");
        // Un verrou par coffre, tenu jusqu'à la fin de la transaction, même entre deux machines. Il vaut aussi pour un coffre
        // qui n'existe pas encore, contrairement à un verrou de ligne.
        await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [id]);
        const out = await fn({
          load: () => read(c, id),
          save: v => c.query('INSERT INTO vaults (id, data) VALUES ($1, $2) ON CONFLICT (id) DO UPDATE SET data = excluded.data, updated_at = now()', [id, JSON.stringify(v)]),
          remove: () => c.query('DELETE FROM vaults WHERE id = $1', [id]),
        });
        await c.query('COMMIT'); // la réponse ne part qu'après : ce qui est annoncé est écrit
        return out;
      } catch (e) {
        await c.query('ROLLBACK').catch(x => { broken = x; });
        throw e;
      } finally { c.release(broken); }
    },
  };
}
