interface ApprovalSelectAllProps {
  eligibleCount: number;
  selectedCount: number;
  disabled?: boolean;
  onToggle: () => void;
}

export function ApprovalSelectAll({ eligibleCount, selectedCount, disabled, onToggle }: ApprovalSelectAllProps) {
  const checked = eligibleCount > 0 && selectedCount === eligibleCount;
  const mixed = selectedCount > 0 && !checked;

  return (
    <label style={{ display: "inline-flex", alignItems: "center", gap: 6, minWidth: 44, minHeight: 44 }}>
      <input
        type="checkbox"
        aria-label="승인 카드 전체 선택"
        checked={checked}
        disabled={disabled || eligibleCount === 0}
        onChange={onToggle}
        ref={(input) => { if (input) input.indeterminate = mixed; }}
      />
      전체 선택
    </label>
  );
}
