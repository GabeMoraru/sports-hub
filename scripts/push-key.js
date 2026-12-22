// The key notifications are signed with (functions/src/push/keys.ts), made once by scripts/deploy-server.js and kept in
// Google Secret Manager only. Every phone that said yes is tied to it: another key would silence them all for good, so
// anything unclear stops here instead of making one.
import {createPrivateKey} from '../functions/src/push/keys.ts';

export const PUSH_SECRET = 'PUSH_PRIVATE_KEY';

/**
 * `gcloud(args, input)` answers what the command printed and throws when it fails; `input` is typed into it, so the key
 * is never part of a command. Says whether a key was made.
 */
export function ensurePushKey(gcloud) {
  // a list, not "is it there?": a refused or failed question throws, where a plain no could be taken for "missing"
  const secrets = gcloud(['secrets', 'list', '--format=value(name)']).split('\n');
  const isThere = secrets.some((name) => name.trim().split('/').at(-1) === PUSH_SECRET);
  if (!isThere) {
    // refused by Google when the secret exists after all
    gcloud(['secrets', 'create', PUSH_SECRET, '--replication-policy=automatic', '--data-file=-'], createPrivateKey());
    return true;
  }
  const versions = gcloud([
    'secrets',
    'versions',
    'list',
    PUSH_SECRET,
    '--sort-by=~createTime',
    '--format=value(state)',
  ])
    .split('\n')
    .map((state) => state.trim().toLowerCase())
    .filter(Boolean);
  // cut off between the secret and its first version: no phone can know a key that never was
  if (!versions.length) {
    gcloud(['secrets', 'versions', 'add', PUSH_SECRET, '--data-file=-'], createPrivateKey());
    return true;
  }
  if (versions[0] !== 'enabled')
    throw new Error(`The newest version of ${PUSH_SECRET} is ${versions[0]}: enable it again in Google Secret Manager`);
  return false;
}
