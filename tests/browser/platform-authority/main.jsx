import {createRoot} from 'react-dom/client';
import {useState} from 'react';
import MainLayout from '../../../src/components/MainLayout';
import {FixtureAuth} from '../wpux002/auth';
import '../../../src/index.css';
function Fixture(){
 const [selected,setSelected]=useState(false),[scope,setScope]=useState('platform');
 const org={id:'synthetic-org',name:'El Criollo'},unit={id:'unit',name:'Unidad'};
 const enabled=key=>['bancos','personal'].includes(key);
 return <FixtureAuth.Provider value={{user:{email:'synthetic@example.invalid'},activeOrganization:selected?org:null,organizationId:selected?org.id:null,activeOperationalUnit:selected?unit:null,availableOperationalUnits:selected?[unit]:[],availableOrganizations:[org],navigationScope:scope,setNavigationScope:setScope,switchOperationalUnit:()=>{},switchOrganization:id=>{setSelected(!!id);setScope(id?'organization':'platform');},isModuleEnabled:key=>selected&&enabled(key),can:()=>selected,platformCan:()=>true,logout:async()=>{},updatePassword:async()=>{}}}><MainLayout/></FixtureAuth.Provider>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);
