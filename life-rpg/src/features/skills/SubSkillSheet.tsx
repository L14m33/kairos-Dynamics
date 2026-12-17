import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Trash2 } from 'lucide-react';
import type { SkillId, SubSkill } from '@/domain/schemas';
import { SKILLS } from '@/domain/skills';
import { addSubSkill, deleteSubSkill, updateSubSkill } from '@/services/subSkillService';
import { Sheet } from '@/components/ui/Sheet';
import { Button } from '@/components/ui/Button';
import { TextAreaField, TextField } from '@/components/ui/Field';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { useToast } from '@/components/ui/Toast';
import { errorMessage } from '@/lib/errors';
import { useOpenSession } from '@/hooks/useOpenSession';

const FormSchema = z.object({
  name: z.string().trim().min(2, 'Mínimo 2 caracteres').max(40, 'Máximo 40 caracteres'),
  description: z.string().trim().max(200, 'Máximo 200 caracteres'),
});
type FormValues = z.infer<typeof FormSchema>;

interface SubSkillSheetProps {
  open: boolean;
  onClose: () => void;
  skillId: SkillId;
  /** Si se indica, se edita; si no, se crea una nueva. */
  subSkill?: SubSkill;
}

/** Crear o editar una subhabilidad propia. */
export function SubSkillSheet(props: SubSkillSheetProps) {
  const session = useOpenSession(props.open);
  return <SubSkillSheetBody key={session} {...props} />;
}

function SubSkillSheetBody({ open, onClose, skillId, subSkill }: SubSkillSheetProps) {
  const toast = useToast();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const form = useForm<FormValues>({
    resolver: zodResolver(FormSchema),
    defaultValues: { name: subSkill?.name ?? '', description: subSkill?.description ?? '' },
  });

  const submit = form.handleSubmit(async (values) => {
    try {
      if (subSkill) {
        await updateSubSkill(subSkill.id, values);
        toast.push({ tone: 'success', title: 'Subhabilidad actualizada' });
      } else {
        await addSubSkill({ skillId, ...values });
        toast.push({ tone: 'success', title: 'Subhabilidad creada', message: `${values.name} · ${SKILLS[skillId].name}` });
      }
      onClose();
    } catch (e) {
      form.setError('name', { message: errorMessage(e) });
    }
  });

  const remove = async () => {
    if (!subSkill) return;
    try {
      await deleteSubSkill(subSkill.id);
      toast.push({ tone: 'success', title: 'Subhabilidad eliminada' });
      onClose();
    } catch (e) {
      toast.push({ tone: 'error', title: 'No se pudo eliminar', message: errorMessage(e) });
    }
  };

  const busy = form.formState.isSubmitting;
  return (
    <>
      <Sheet
        open={open}
        onClose={onClose}
        dismissible={!busy}
        title={subSkill ? 'Editar subhabilidad' : 'Nueva subhabilidad'}
        description={`Dentro de ${SKILLS[skillId].name}. Gana XP en ella eligiéndola al registrar actividades o en misiones.`}
        footer={
          <div className="flex gap-3">
            {subSkill ? (
              <Button variant="ghost" icon={Trash2} onClick={() => setConfirmDelete(true)} disabled={busy} aria-label="Eliminar subhabilidad" />
            ) : null}
            <Button variant="secondary" block onClick={onClose} disabled={busy}>
              Cancelar
            </Button>
            <Button variant="primary" block type="submit" form="subskill-form" loading={busy}>
              Guardar
            </Button>
          </div>
        }
      >
        <form id="subskill-form" className="space-y-4" onSubmit={submit} noValidate>
          <TextField
            label="Nombre"
            required
            maxLength={40}
            placeholder="Ej.: Idiomas, Oratoria, Python…"
            error={form.formState.errors.name?.message}
            {...form.register('name')}
            data-autofocus
          />
          <TextAreaField
            label="Descripción (opcional)"
            rows={3}
            maxLength={200}
            error={form.formState.errors.description?.message}
            {...form.register('description')}
          />
        </form>
      </Sheet>
      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={remove}
        tone="danger"
        title="Eliminar subhabilidad"
        confirmLabel="Eliminar"
        message={
          <p>
            Se eliminará <strong className="text-ink-50">{subSkill?.name}</strong>. Solo es posible si todavía no tiene progreso, registros ni misiones
            asociadas.
          </p>
        }
      />
    </>
  );
}
