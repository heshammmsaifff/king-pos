import React from "react";
import { CustomersPanel } from "./CustomersPanel";

interface CustomersModalProps {
  cashierName: string;
  activeShiftId?: string | null;
  onCustomersChanged?: (updatedShift?: any) => void;
  onClose: () => void;
}

export const CustomersModal: React.FC<CustomersModalProps> = ({
  cashierName,
  activeShiftId,
  onCustomersChanged,
  onClose,
}) => {
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-content"
        style={{ maxWidth: "1050px", width: "94vw", maxHeight: "90vh", display: "flex", flexDirection: "column" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h3 className="modal-title">👥 العملاء والحسابات</h3>
          <button className="modal-close" onClick={onClose}>×</button>
        </div>
        <div className="modal-body" style={{ overflowY: "auto" }}>
          <CustomersPanel
            cashierName={cashierName}
            activeShiftId={activeShiftId}
            onCustomersChanged={onCustomersChanged}
          />
        </div>
        <div className="modal-footer">
          <button type="button" className="btn-secondary" onClick={onClose}>إغلاق</button>
        </div>
      </div>
    </div>
  );
};
