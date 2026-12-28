import {
  COLLABORATOR_PERMISSION_CODES,
  STORE_PERMISSION_PRESETS,
  isCollaboratorPermissionCode,
} from './store-permissions';

describe('purchase-order collaborator permission', () => {
  it('is explicitly assignable but is not granted by a default preset', () => {
    const permission = 'inventory.manage_purchase_orders';
    expect(isCollaboratorPermissionCode(permission)).toBe(true);
    expect(COLLABORATOR_PERMISSION_CODES).toContain(permission);
    expect(
      Object.values(STORE_PERMISSION_PRESETS).some((preset) =>
        preset.some((code) => code === permission),
      ),
    ).toBe(false);
  });

  it('makes prescription data explicitly assignable without including it in a default preset', () => {
    const permission = 'inventory.view_prescription_data';
    expect(isCollaboratorPermissionCode(permission)).toBe(true);
    expect(COLLABORATOR_PERMISSION_CODES).toContain(permission);
    expect(
      Object.values(STORE_PERMISSION_PRESETS).some((preset) =>
        preset.some((code) => code === permission),
      ),
    ).toBe(false);
  });
});
