#!/usr/bin/env node
// Creates the first Super Admin. Works only while no staff exist.
// Usage: npm run create-admin -- you@example.com

import { createClient } from '@supabase/supabase-js';
import { existsSync } from 'node:fs';
import readline from 'node:readline';

if (existsSync('.env.local')) process.loadEnvFile('.env.local');

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;
const email = (process.argv[2] ?? '').trim().toLowerCase();

function fail(message) {
  console.error(`\n${message}\n`);
  process.exit(1);
}

if (!url || !secret) fail('Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local first.');
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail('Usage: npm run create-admin -- you@example.com');

/** Reads a line without echoing it to the terminal. */
function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => {
      if (s.includes(question)) rl.output.write(s);
      else if (s.includes('\n') || s.includes('\r')) rl.output.write('\n');
      else rl.output.write('*');
    };
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer);
    });
  });
}

const supabase = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });

const { count, error: countError } = await supabase.from('staff_members').select('user_id', { count: 'exact', head: true });
if (countError) fail(`Could not reach the database: ${countError.message}\nDid you run the migrations?`);
if ((count ?? 0) > 0) fail('Staff already exist. Invite new people from Admin > Users & roles instead.');

const password = await askHidden('Password for the Super Admin (at least 12 characters): ');
if (password.length < 12) fail('Use at least 12 characters.');
const again = await askHidden('Repeat the password: ');
if (password !== again) fail('The passwords do not match.');

let userId;
const { data: existing } = await supabase.rpc('user_id_by_email', { p_email: email });
if (existing) {
  userId = existing;
  const { error } = await supabase.auth.admin.updateUserById(userId, { password, email_confirm: true });
  if (error) fail(`Could not update the existing account: ${error.message}`);
  console.log('An account with this email existed; its password was updated.');
} else {
  const { data, error } = await supabase.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: 'Super Admin' } });
  if (error || !data.user) fail(`Could not create the user: ${error?.message}`);
  userId = data.user.id;
}

const { error: staffError } = await supabase.from('staff_members').insert({ user_id: userId, role_code: 'super_admin', is_active: true });
if (staffError) fail(`Could not grant the Super Admin role: ${staffError.message}`);
await supabase.from('audit_log').insert({ actor_id: userId, action: 'bootstrap', entity: 'staff_members', entity_id: userId, after: { role: 'super_admin', via: 'create-super-admin script' } });

console.log(`\nDone. ${email} is now a Super Admin.`);
console.log('Sign in at /admin/login and set up your authenticator app.\n');
