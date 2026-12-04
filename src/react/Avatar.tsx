import type { PinUser } from '../core/types';
import { colorFor, initials } from '../core/avatar';

export function Avatar({ user, size = 28 }: { user: PinUser; size?: number }) {
  return (
    <span
      className="pt-avatar"
      style={{ width: size, height: size, background: colorFor(user.id) }}
      title={user.name}
      aria-hidden="true"
    >
      {user.avatarUrl ? <img src={user.avatarUrl} alt="" /> : initials(user.name)}
    </span>
  );
}
