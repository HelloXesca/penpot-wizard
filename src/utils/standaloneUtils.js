import { ClientQueryType } from '@/types/types';

export const isStandaloneMode = import.meta.env.VITE_STANDALONE_MODE === 'true';

const genericMockResponse = {
  success: true,
  message: 'Plugin unavailable - running in standalone mode',
  payload: {
    pluginUnavailable: true,
  },
};

export const STANDALONE_MOCK_RESPONSES = {
  [ClientQueryType.GET_USER_DATA]: {
    success: true,
    message: 'Standalone mode - mock user',
    payload: {
      name: 'Standalone User',
      id: 'standalone-id',
    },
  },
  [ClientQueryType.GET_CURRENT_PAGE]: {
    success: true,
    message: 'Standalone mode - mock page',
    payload: {
      name: 'Mock Page',
      id: 'mock-page-id',
      shapes: [],
      components: [],
      flows: [],
    },
  },
  [ClientQueryType.GET_SELECTED_SHAPES]: {
    success: true,
    message: 'No selection in standalone',
    payload: {
      selectedShapeIds: [],
    },
  },
  [ClientQueryType.GET_FONTS]: {
    success: true,
    message: 'Standalone mode - mock fonts',
    payload: {
      fonts: [{ name: 'Inter', fontId: 'inter', fontFamily: 'Inter' }],
    },
  },
  [ClientQueryType.SCRIPT_CAPS]: {
    success: true,
    message: 'Standalone mode - no script evaluator',
    payload: {
      evaluator: 'none',
      fetchRemoved: false,
      undoBlock: false,
      waitForSave: false,
      waitForLayoutUpdate: false,
      flags: {},
      penpotVersion: null,
    },
  },
  [ClientQueryType.SCRIPT_RUN]: {
    success: false,
    message: 'Standalone mode - scripts cannot run',
    payload: { error: 'Script execution unavailable in standalone mode' },
  },
  [ClientQueryType.SCRIPT_ABORT]: {
    success: true,
    message: 'Standalone mode - nothing to abort',
    payload: { known: false },
  },
  [ClientQueryType.SCRIPT_BEGIN]: {
    success: true,
    message: 'Standalone mode - no undo block',
    payload: { undoGrouped: false },
  },
  [ClientQueryType.SCRIPT_END]: {
    success: true,
    message: 'Standalone mode - nothing to end',
    payload: { deleted: 0, deleteFailures: [] },
  },
};

export const getMockResponse = (type) => {
  return STANDALONE_MOCK_RESPONSES[type] ?? genericMockResponse;
};
