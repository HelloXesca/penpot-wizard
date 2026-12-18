import { createApiFacade } from '../../apiFacade'
import { scriptableTools } from '@/assets/tools/scriptableTools'
import { dispatchClientQuery } from '../../../dispatch'

globalThis.__facadeEntry = { createApiFacade, scriptableTools, dispatchClientQuery }
