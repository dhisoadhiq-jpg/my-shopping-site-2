'use client';

import { useActionState } from 'react';
import { FormMessage, SubmitButton } from '@/components/ui';
import { ROLE_OPTIONS } from './roles';
import { inviteStaff, removeStaff, resetStaffMfa, updateStaff } from './actions';

export function InviteForm() {
  const [state, action] = useActionState(inviteStaff, null);
  return (
    <form action={action} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-[1fr_200px_auto] sm:items-end">
        <div>
          <label htmlFor="invite-email" className="label">
            Email
          </label>
          <input id="invite-email" name="email" type="email" required className="input" />
        </div>
        <div>
          <label htmlFor="invite-role" className="label">
            Role
          </label>
          <select id="invite-role" name="role" required defaultValue="viewer" className="input">
            {ROLE_OPTIONS.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
        </div>
        <SubmitButton pendingText="Sending…">Invite</SubmitButton>
      </div>
      <FormMessage state={state} />
    </form>
  );
}

export function StaffRowActions({ userId, role, active, isSelf }: { userId: string; role: string; active: boolean; isSelf: boolean }) {
  const [state, action] = useActionState(updateStaff, null);
  const [mfa, mfaAction] = useActionState(resetStaffMfa, null);
  const [rem, remAction] = useActionState(removeStaff, null);
  if (isSelf) return <span className="text-xs text-stone-500">This is you</span>;
  const message = rem ?? mfa ?? state;

  return (
    <div className="space-y-2">
      <form action={action} className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="userId" value={userId} />
        <select name="role" defaultValue={role} aria-label="Role" className="input w-40 py-1.5 text-xs">
          {ROLE_OPTIONS.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-1 text-xs">
          <input type="checkbox" name="active" defaultChecked={active} className="accent-brand-700" />
          Active
        </label>
        <SubmitButton className="btn btn-sm">Save</SubmitButton>
      </form>
      <div className="flex gap-3">
        <form action={mfaAction}>
          <input type="hidden" name="userId" value={userId} />
          <SubmitButton className="link text-xs" confirm="Reset their authenticator? They must set it up again at next sign in.">
            Reset 2-step
          </SubmitButton>
        </form>
        <form action={remAction}>
          <input type="hidden" name="userId" value={userId} />
          <SubmitButton className="link text-xs text-rose-700" confirm="Remove staff access for this person?">
            Remove access
          </SubmitButton>
        </form>
      </div>
      <FormMessage state={message} />
    </div>
  );
}
