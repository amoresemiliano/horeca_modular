import { useState } from 'react';

export const TENANT_FIELDS = [
  ['name','Nombre visible'], ['code','Código único'], ['trade_name','Nombre comercial'],
  ['legal_name','Razón social'], ['tax_id','Identificación fiscal'], ['tax_id_type','Tipo de identificación fiscal'],
  ['business_address','Dirección fiscal / comercial'], ['country_code','País (ISO, por ejemplo ES)'],
  ['currency','Moneda base (ISO, por ejemplo EUR)'], ['timezone','Zona horaria'],
  ['contact_email','Correo de contacto'], ['contact_phone','Teléfono de contacto'],
];
export default function TenantDetailsForm({ tenant, disabled, onSave }) {
  const [values,setValues] = useState(Object.fromEntries(TENANT_FIELDS.map(([key])=>[key,tenant?.[key] ?? ({country_code:'ES',currency:'EUR',timezone:'Europe/Madrid',tax_id_type:'CIF'}[key] || '')])));
  return <form className="space-y-4" onSubmit={e=>{e.preventDefault();onSave(values)}}>
    <p className="text-gray-600">Los datos legales y de contacto son opcionales. Introduce únicamente información confirmada.</p>
    {[['Organización',0,3],['Datos fiscales',3,7],['Localización',7,10],['Contacto',10,12]].map(([heading,start,end])=><fieldset key={heading} className="admin-form-group"><legend>{heading}</legend><div className="grid sm:grid-cols-2 gap-4">{TENANT_FIELDS.slice(start,end).map(([key,label])=><label key={key} className="block">{label}
      {key==='tax_id_type'?<select className="block border rounded p-2 w-full" disabled={disabled} value={values[key]} onChange={e=>setValues({...values,[key]:e.target.value})}>{['CIF','NIF','NIE','VAT','CUIT','CUIL','DNI','OTHER'].map(v=><option key={v}>{v}</option>)}</select>:
      <input className="block border rounded p-2 w-full" disabled={disabled} required={['name','code','country_code','currency','timezone'].includes(key)} type={key==='contact_email'?'email':key==='contact_phone'?'tel':'text'} maxLength={key==='business_address'?1000:key==='code'?80:200} value={values[key]} onChange={e=>{const value=key==='country_code'||key==='currency'?e.target.value.toUpperCase():e.target.value; setValues(old=>key==='country_code' && value==='AR' && old.country_code!=='AR'?{...old,country_code:value,currency:'ARS',tax_id_type:'CUIT',timezone:''}:{...old,[key]:value});}}/>}
    </label>)}</div></fieldset>)}
    <button disabled={disabled} className="admin-primary">{tenant?'Guardar información del tenant':'Crear tenant'}</button>
  </form>;
}
