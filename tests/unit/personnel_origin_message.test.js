import { describe, expect, it, vi } from 'vitest';
vi.mock('../../src/lib/supabase', () => ({ supabase: {} }));
import { personnelDeniedMessage } from '../../src/modules/personnel-live/adminClient';
describe('Personnel origin rejection message', () => {
  it('explains that a preview must use an authorized environment', () => {
    expect(personnelDeniedMessage('horecamodular-preview.vercel.app')).toContain('entorno autorizado');
  });
  it('does not describe other denials as expired sessions', () => {
    for (const hostname of ['horecamodular-git-dev-vegen-s-projects.vercel.app','example.com']) expect(personnelDeniedMessage(hostname)).not.toContain('iniciar sesión');
  });
});
