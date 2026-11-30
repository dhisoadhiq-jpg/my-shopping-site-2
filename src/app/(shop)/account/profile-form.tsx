'use client';

import { useActionState } from 'react';
import { FormMessage, SubmitButton } from '@/components/ui';
import { updateProfile } from './actions';

export function ProfileForm({ fullName, phone }: { fullName: string; phone: string }) {
  const [state, action] = useActionState(updateProfile, null);
  return (
    <form action={action} className="space-y-4">
      <div>
        <label htmlFor="fullName" className="label">
          Full name
        </label>
        <input id="fullName" name="fullName" defaultValue={fullName} required maxLength={120} className="input" />
      </div>
      <div>
        <label htmlFor="phone" className="label">
          Mobile number
        </label>
        <input id="phone" name="phone" type="tel" defaultValue={phone} required maxLength={20} className="input" />
      </div>
      <FormMessage state={state} />
      <SubmitButton>Save</SubmitButton>
    </form>
  );
}
