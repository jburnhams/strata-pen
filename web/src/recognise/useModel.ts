// A recogniser's weights are a chunk of their own, fetched the first time a screen that needs them opens.
import { useLoad } from 'strata-react'
import { type PackedModel, unpack } from './model'

const files = {
  drawings: () => import('./models/drawings.json'),
  letters: () => import('./models/letters.json'),
}

export function useModel(name: keyof typeof files) {
  return useLoad({
    queryKey: ['model', name],
    queryFn: async () => unpack((await files[name]()).default as PackedModel),
    staleTime: Infinity,
    gcTime: Infinity,
  })
}
