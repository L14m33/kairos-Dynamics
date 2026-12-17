import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type { Avatar, Player } from '@/domain/schemas';
import { updatePlayer } from '@/services/playerService';
import { Sheet } from '@/components/ui/Sheet';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { useToast } from '@/components/ui/Toast';
import { AvatarPicker } from '@/components/game/AvatarPicker';
import { errorMessage } from '@/lib/errors';
import { useOpenSession } from '@/hooks/useOpenSession';

const FormSchema = z.object({
  name: z.string().trim().min(1, 'Escribe tu nombre de jugador').max(32, 'Máximo 32 caracteres'),
  title: z.string().trim().max(48, 'Máximo 48 caracteres'),
});
type FormValues = z.infer<typeof FormSchema>;

interface EditProfileSheetProps {
  open: boolean;
  onClose: () => void;
  player: Player;
}

export function EditProfileSheet(props: EditProfileSheetProps) {
  const session = useOpenSession(props.open);
  return <EditProfileBody key={session} {...props} />;
}

function EditProfileBody({ open, onClose, player }: EditProfileSheetProps) {
  const toast = useToast();
  const [avatar, setAvatar] = useState<Avatar>(player.avatar);
  const form = useForm<FormValues>({ resolver: zodResolver(FormSchema), defaultValues: { name: player.name, title: player.title } });

  const submit = form.handleSubmit(async (values) => {
    try {
      await updatePlayer({ ...values, avatar });
      toast.push({ tone: 'success', title: 'Perfil actualizado' });
      onClose();
    } catch (e) {
      toast.push({ tone: 'error', title: 'No se pudo guardar', message: errorMessage(e) });
    }
  });
  const busy = form.formState.isSubmitting;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      dismissible={!busy}
      title="Editar perfil"
      footer={
        <div className="flex gap-3">
          <Button variant="secondary" block onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button variant="primary" block type="submit" form="profile-form" loading={busy}>
            Guardar
          </Button>
        </div>
      }
    >
      <form id="profile-form" className="space-y-4" onSubmit={submit} noValidate>
        <TextField label="Nombre de jugador" required maxLength={32} error={form.formState.errors.name?.message} {...form.register('name')} />
        <TextField label="Título (opcional)" maxLength={48} error={form.formState.errors.title?.message} {...form.register('title')} />
        <div className="divider-glow" />
        <AvatarPicker value={avatar} onChange={setAvatar} name={form.watch('name')} allowImage />
      </form>
    </Sheet>
  );
}
