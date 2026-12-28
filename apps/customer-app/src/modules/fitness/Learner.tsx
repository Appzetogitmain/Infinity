import { View } from 'react-native'
import { ADULT, learnerSchema } from '@shared/contracts/fitness'
import { Field, Option, box } from './parts'

export type LearnerForm = { isOn: boolean; name: string; age: string; guardianName: string; guardianPhone: string }
export const noLearner = (user: { name: string; phone: string }): LearnerForm => ({ age: '', guardianName: user.name, guardianPhone: user.phone, isOn: false, name: '' })

/** What is sent, or the first problem with it. */
export function readLearner({ isOn, age, ...form }: LearnerForm) {
  if (!isOn) return {}
  const checked = learnerSchema.safeParse({ ...form, age: /^\d{1,3}$/.test(age.trim()) ? Number(age) : undefined })
  if (!checked.success) return { problem: checked.error.issues[0]!.message }
  // Nobody needs to know the guardian of an adult.
  const { name, age: years } = checked.data
  return { learner: years < ADULT ? checked.data : { age: years, guardianName: '', guardianPhone: '', name } }
}

/** Books the place for someone else, such as a child. The customer is the guardian unless they change it. */
export function LearnerFields({ form, onChange }: { form: LearnerForm; onChange: (form: LearnerForm) => void }) {
  const set = (part: Partial<LearnerForm>) => onChange({ ...form, ...part })
  const isChild = /^\d+$/.test(form.age) && Number(form.age) < ADULT
  return (
    <>
      <Option label="Book for my child or someone else" on={form.isOn} onPress={() => set({ isOn: !form.isOn })} role="checkbox" />
      {form.isOn && (
        <>
          <View style={box.row}>
            <Field label="Name of the learner" maxLength={80} onChangeText={(name) => set({ name })} style={box.fill} value={form.name} />
            <Field keyboardType="number-pad" label="Age" maxLength={3} onChangeText={(age) => set({ age })} value={form.age} />
          </View>
          {isChild && (
            <>
              <Field label="Guardian" maxLength={80} onChangeText={(guardianName) => set({ guardianName })} value={form.guardianName} />
              <Field keyboardType="phone-pad" label="Phone of the guardian" maxLength={14} onChangeText={(guardianPhone) => set({ guardianPhone })} value={form.guardianPhone} />
            </>
          )}
        </>
      )}
    </>
  )
}
