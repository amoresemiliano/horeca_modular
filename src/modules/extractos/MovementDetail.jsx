import FinanceDialog from './FinanceDialog';
import { economicLabels } from '../../domains/finance/domain/economic';
import { currencyAmount } from './ExtractosGraficas';

const statuses = { PENDING:'Pendiente', SUGGESTED:'Sugerida', CONFIRMED:'Confirmada' };
function Field({label,value}) {
  if (value === null || value === undefined || value === '') return null;
  return <div><dt className="text-xs text-gray-500">{label}</dt><dd className="break-words">{value}</dd></div>;
}
export default function MovementDetail({movement:m,onClose}) {
  const parts=(m.descripcion || '').split('·').map(s=>s.trim()).filter(Boolean);
  const account=m.source_account || {};
  return <FinanceDialog title="Detalle del movimiento" onClose={onClose}>
    <dl className="grid gap-3 sm:grid-cols-2">
      <Field label="Fecha" value={m.fecha}/><Field label="Concepto" value={parts[0]}/>
      <Field label="Descripción completa" value={m.descripcion}/><Field label="Detalle completo" value={parts.slice(1).join(' · ')}/>
      <Field label="Cuenta / tarjeta" value={account.name}/><Field label="Institución" value={account.institution}/>
      <Field label="Identificador" value={account.masked_identifier}/><Field label="Importe" value={currencyAmount(Number(m.monto)*100,m.currency)}/>
      <Field label="Moneda" value={m.currency}/><Field label="Referencia bancaria" value={m.external_reference}/>
    </dl>
    {m.allocations?.length > 0 && <section><h3 className="font-semibold">{m.allocations.length > 1 ? 'Asignaciones' : 'Clasificación'}</h3>
      {m.allocations.map((a,i)=><dl key={a.id || i} className="grid gap-3 sm:grid-cols-2 border-t border-gray-100 py-3">
        {m.allocations.length > 1 && <Field label="Importe asignado" value={currencyAmount(Number(a.monto)*100,m.currency)}/>}
        <Field label="Estado" value={statuses[a.classification_status] || a.classification_status}/><Field label="Tipo económico" value={economicLabels[a.economic_type] || a.economic_type}/>
        <Field label="Categoría" value={a.category?.name}/><Field label="Subcategoría" value={a.subcategory?.name}/><Field label="Proveedor / contraparte" value={a.counterparty?.name}/>
        <Field label="Conciliación" value={a.reconciliation_status}/><Field label="Transferencia" value={a.transfer_candidate_id ? 'Vinculada' : null}/><Field label="Notas" value={a.notes}/>
      </dl>)}
    </section>}
  </FinanceDialog>;
}
