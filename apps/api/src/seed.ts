/**
 * Données de démonstration + test de bout en bout via l'API (le serveur doit tourner).
 *   npm run seed
 * Organisateur : +225 07 00 00 00 01, code 1234
 * Joueurs : +225 07 00 00 00 1X
 */
const API = process.env.API_URL ?? 'http://localhost:3001';

let token = '';
async function call<T = any>(method: string, url: string, body?: unknown): Promise<T> {
  const r = await fetch(API + url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${method} ${url} -> ${r.status} ${data.error ?? ''}`);
  return data as T;
}

const players = ['Ali', 'Bakary', 'Cheick', 'Didier', 'Eric', 'Fallou', 'Gaoussou', 'Hamed', 'Ibrahim', 'Jojo'];
const phoneOf = (i: number) => `+2250700000${String(10 + i).padStart(3, '0')}`;

async function main() {
  // Organisateur
  let r = await call('POST', '/api/auth/login', { phone: '+2250700000001' });
  if (r.needPseudo) r = await call('POST', '/api/auth/login', { phone: '+2250700000001', pseudo: 'Organisateur' });
  token = r.token;
  if (!r.user.hasPin) r = await call('POST', '/api/auth/pin', { pin: '1234' });
  else r = await call('POST', '/api/auth/pin/verify', { pin: '1234' });
  token = r.token;
  console.log('✔ organisateur connecté (code 1234)');

  const yesterday = new Date(Date.now() - 2 * 86400_000).toISOString().slice(0, 10);
  const allWeek = [{ days: [0, 1, 2, 3, 4, 5, 6], start: '00:00', end: '23:40' }];

  // 1) Coupe de 8 jouée jusqu'au champion
  const cup = await call('POST', '/api/competitions', { name: 'Coupe de démo', format: 'knockout', season: '2026', visibility: 'public' });
  await call('PATCH', `/api/competitions/${cup.id}`, { consent: true, settings: { startDate: yesterday, availability: allWeek, thirdPlace: true } });
  await call('PUT', `/api/competitions/${cup.id}/participants`, {
    participants: players.slice(0, 8).map((n, i) => ({ displayName: n, phone: phoneOf(i) })),
  });
  const plan = await call('POST', `/api/competitions/${cup.id}/draw`, {});
  console.log(`✔ tirage coupe : ${plan.matches.length} matchs, fin ${plan.endDate}`);
  await call('POST', `/api/competitions/${cup.id}/publish`);
  for (let guard = 0; guard < 20; guard++) {
    const matches: any[] = await call('GET', `/api/competitions/${cup.id}/matches`);
    const todo = matches.filter((m) => !['played', 'forfeit', 'cancelled'].includes(m.status));
    if (!todo.length) break;
    for (const m of todo) {
      const draw = Math.random() < 0.3;
      const hs = Math.floor(Math.random() * 4);
      const as = draw ? hs : (hs + 1 + Math.floor(Math.random() * 2)) % 5;
      await call('POST', `/api/matches/${m.id}/result`, hs === as ? { homeScore: hs, awayScore: as, homePens: 5, awayPens: 4 } : { homeScore: hs, awayScore: as });
    }
  }
  const cupDetail = await call('GET', `/api/competitions/${cup.id}`);
  console.log(`✔ coupe jouée, clôturable : ${cupDetail.canClose}`);
  await call('POST', `/api/competitions/${cup.id}/close`, {});
  const closed = await call('GET', `/api/competitions/${cup.id}`);
  console.log(`✔ palmarès : ${closed.awards.map((a: any) => `${a.label} = ${a.displayName}`).join(' · ')}`);

  // 2) Groupes + phase finale en cours (10 joueurs)
  const gk = await call('POST', '/api/competitions', { name: 'Ligue des potes', format: 'groups_knockout', season: '2026-27', visibility: 'private' });
  await call('PATCH', `/api/competitions/${gk.id}`, { consent: true, settings: { startDate: yesterday, groupSize: 5, qualifiersPerGroup: 2 } });
  await call('PUT', `/api/competitions/${gk.id}/participants`, {
    participants: players.map((n, i) => ({ displayName: n, phone: phoneOf(i) })),
  });
  await call('POST', `/api/competitions/${gk.id}/draw`, {});
  await call('POST', `/api/competitions/${gk.id}/publish`);
  const gm: any[] = await call('GET', `/api/competitions/${gk.id}/matches`);
  // tous les matchs de groupes sauf 3 -> on voit la phase de groupes en cours
  for (const m of gm.slice(0, Math.max(0, gm.length - 3))) {
    await call('POST', `/api/matches/${m.id}/result`, { homeScore: Math.floor(Math.random() * 4), awayScore: Math.floor(Math.random() * 4) });
  }
  console.log(`✔ « Ligue des potes » : ${gm.length} matchs de groupes, ${gm.length - 3} saisis`);

  // 3) Terminer les groupes -> phase finale générée automatiquement
  for (const m of gm.slice(-3)) await call('POST', `/api/matches/${m.id}/result`, { homeScore: 2, awayScore: 1 });
  const after = await call('GET', `/api/competitions/${gk.id}/standings`);
  const ko = after.brackets[0]?.state;
  console.log(`✔ phase finale créée : tableau de ${ko?.size}, demi 1 = ${ko?.rounds[0][0].a} vs ${ko?.rounds[0][0].b}`);

  // 4) Correction d'un résultat de groupe -> demande de confirmation si les qualifiés changent
  const s = await call('GET', `/api/competitions/${gk.id}/stats`);
  console.log(`✔ stats : ${s.stats.goals} buts, moyenne ${s.stats.avgGoals}`);

  // 5) Vue participant
  token = '';
  const p = await call('POST', '/api/auth/login', { phone: phoneOf(0) });
  token = p.token;
  const home = await call('GET', '/api/me/home');
  console.log(`✔ participant ${p.user.pseudo} : prochain match ${home.nextMatch ? `${home.nextMatch.homeName} – ${home.nextMatch.awayName}` : 'aucun'}, ${home.positions.length} classement(s)`);
  let blocked = false;
  try {
    await call('POST', `/api/matches/${gm[0].id}/result`, { homeScore: 9, awayScore: 0 });
  } catch {
    blocked = true;
  }
  console.log(`✔ un participant ne peut pas saisir de résultat : ${blocked}`);
  console.log('\nTerminé. Organisateur : 07 00 00 00 01 (Côte d’Ivoire), code 1234.');
}

main().catch((e) => {
  console.error('✘', e.message);
  process.exit(1);
});
