import { withDeviceFile } from './device-file.js';
import { schema, eventsQuery, requestsQuery, insertRequest, validRequest } from './club.js';

export function localClub(input) {
  return withDeviceFile('club.sqlite', (db, fresh) => {
    db.run('PRAGMA foreign_keys = ON');
    if (fresh) {
      db.run(schema);
      db.run("INSERT INTO members(id, login) VALUES('local', 'Członek koła')");
    }
    if (input) {
      if (!validRequest(input)) throw new Error('Sprawdź dane zgłoszenia.');
      db.run(insertRequest, [crypto.randomUUID(), input.eventId, 'local', input.purpose.trim(), input.cents]);
    }
    const events = [], requests = [];
    db.each(eventsQuery, row => events.push(row));
    db.each(requestsQuery, ['local'], row => requests.push(row));
    return { value: { login: 'Członek koła', events, requests }, changed: fresh || Boolean(input) };
  });
}
