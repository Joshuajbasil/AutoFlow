import {it,expect,vi} from 'vitest'
import {render,screen} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ServiceForm from './components/ServiceForm'
import {api} from './services/api'
it('converts dollar prices and percentage points and submits only part references and quantities',async()=>{
 const submit=vi.spyOn(api,'post').mockResolvedValue({data:''})
 const actor=userEvent.setup()
 render(<ServiceForm done={()=>{}} action={{path:'/estimate',title:'Estimate',fields:[['rate','Hourly rate'],['bps','Tax']],items:[]}} parts={[{_id:'test',name:'Filter',sku:'F',quantity:4,price:899}]}/>)
 await actor.type(screen.getByLabelText(/Hourly rate/),'105.75')
 await actor.type(screen.getByLabelText(/Tax/),'7.25')
 await actor.click(screen.getByText('+ Add part'))
 await actor.click(screen.getByRole('combobox'))
 await actor.click(screen.getByRole('option',{name:/Filter/}))
 await actor.click(screen.getByText('Save'))
 expect(submit).toHaveBeenCalledWith('/estimate',{rate:10575,bps:725,parts:[{part:'test',qty:1}]})
 submit.mockRestore()
})
