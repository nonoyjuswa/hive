import { describe,it,expect } from 'vitest'
import { diffValues } from './auditDiff'
describe('diffValues',()=>{
 it('shows inserted fields',()=>expect(diffValues(null,{name:'New'})).toEqual([{key:'name',before:'None',after:'New'}]))
 it('shows changed fields',()=>expect(diffValues({name:'Old',updated_at:'x'},{name:'New',updated_at:'y'})).toEqual([{key:'name',before:'Old',after:'New'}]))
 it('shows deleted fields',()=>expect(diffValues({name:'Old'},null)).toEqual([{key:'name',before:'Old',after:'None'}]))
 it('ignores no-change records',()=>expect(diffValues({name:'Same'},{name:'Same'})).toEqual([]))
})
