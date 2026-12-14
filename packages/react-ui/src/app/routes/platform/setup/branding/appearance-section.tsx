import { typeboxResolver } from '@hookform/resolvers/typebox';
import { Static, Type } from '@sinclair/typebox';
import { useMutation } from '@tanstack/react-query';
import { t } from 'i18next';
import { ImageIcon } from 'lucide-react';
import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { ColorPicker } from '@/components/ui/color-picker';
import {
  Form,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { flagsHooks } from '@/hooks/flags-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { platformApi } from '@/lib/platforms-api';

const FormSchema = Type.Object({
  name: Type.String({ minLength: 1 }),
  color: Type.String({ minLength: 1 }),
});

type FormSchema = Static<typeof FormSchema>;

type LogoFieldProps = {
  label: string;
  currentUrl: string;
  inputRef: React.RefObject<HTMLInputElement>;
  inputId: string;
  onFileSelected: () => void;
};

const LogoField = ({
  label,
  currentUrl,
  inputRef,
  inputId,
  onFileSelected,
}: LogoFieldProps) => {
  return (
    <FormItem className="grid space-y-2">
      <FormLabel htmlFor={inputId}>{label}</FormLabel>
      <div className="flex flex-row gap-3 items-center">
        <div className="size-10 rounded border border-border flex items-center justify-center bg-muted shrink-0 overflow-hidden">
          {currentUrl ? (
            <img
              src={currentUrl}
              alt={label}
              className="size-full object-contain p-1"
            />
          ) : (
            <ImageIcon className="size-4 text-muted-foreground" />
          )}
        </div>
        <Input
          type="file"
          ref={inputRef}
          accept="image/*"
          id={inputId}
          className="rounded-sm"
          onChange={onFileSelected}
        />
      </div>
    </FormItem>
  );
};

export const AppearanceSection = () => {
  const { platform } = platformHooks.useCurrentPlatform();
  const branding = flagsHooks.useWebsiteBranding();
  const [hasFileChanges, setHasFileChanges] = useState(false);

  const form = useForm<FormSchema>({
    defaultValues: {
      name: platform?.name ?? '',
      color: platform?.primaryColor ?? '',
    },
    resolver: typeboxResolver(FormSchema),
  });

  const logoRef = useRef<HTMLInputElement>(null);
  const iconRef = useRef<HTMLInputElement>(null);
  const faviconRef = useRef<HTMLInputElement>(null);

  const markFileChanged = () => setHasFileChanges(true);

  const { mutate: updatePlatform, isPending } = useMutation({
    mutationFn: async () => {
      const logo = logoRef.current?.files?.[0];
      const icon = iconRef.current?.files?.[0];
      const favicon = faviconRef.current?.files?.[0];

      const formdata = new FormData();
      formdata.append('name', form.getValues().name);
      formdata.append('primaryColor', form.getValues().color);
      if (logo) formdata.append('fullLogo', logo);
      if (icon) formdata.append('logoIcon', icon);
      if (favicon) formdata.append('favIcon', favicon);

      await platformApi.updateWithFormData(formdata, platform.id);
      window.location.reload();
    },
    onSuccess: () => {
      toast.success(t('Your changes have been saved.'), { duration: 3000 });
      setHasFileChanges(false);
      form.reset(form.getValues());
    },
  });

  const canSave = form.formState.isDirty || hasFileChanges;

  return (
    <>
      <Separator className="my-2" />

      <Form {...form}>
        <form
          className="grid space-y-8 mt-4"
          onSubmit={form.handleSubmit(() => updatePlatform())}
        >
          {/* Platform Identity */}
          <div className="space-y-4">
            <div className="text-base font-semibold">{t('Platform Identity')}</div>
            <div className="max-w-[480px] space-y-4">
              <FormField
                name="name"
                render={({ field }) => (
                  <FormItem className="grid space-y-2">
                    <FormLabel htmlFor="name">{t('Platform Name')}</FormLabel>
                    <Input
                      {...field}
                      required
                      id="name"
                      placeholder={t('My Platform')}
                      className="rounded-sm"
                    />
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
          </div>

          {/* Logo Assets */}
          <div className="space-y-4">
            <div className="text-base font-semibold">{t('Logo Assets')}</div>
            <p className="text-sm text-muted-foreground -mt-2">
              {t('Upload images to replace default logos. PNG or SVG recommended.')}
            </p>
            <div className="max-w-[480px] space-y-4">
              <LogoField
                label={t('Full Logo')}
                currentUrl={branding.logos.fullLogoUrl}
                inputRef={logoRef}
                inputId="logoFile"
                onFileSelected={markFileChanged}
              />
              <LogoField
                label={t('Logo Icon')}
                currentUrl={branding.logos.logoIconUrl}
                inputRef={iconRef}
                inputId="iconFile"
                onFileSelected={markFileChanged}
              />
              <LogoField
                label={t('Favicon')}
                currentUrl={branding.logos.favIconUrl}
                inputRef={faviconRef}
                inputId="faviconFile"
                onFileSelected={markFileChanged}
              />
            </div>
          </div>

          {/* Brand Colors */}
          <div className="space-y-4">
            <div className="text-base font-semibold">{t('Brand Colors')}</div>
            <div className="max-w-[480px] space-y-4">
              <FormField
                name="color"
                render={({ field }) => (
                  <FormItem className="grid space-y-2">
                    <FormLabel htmlFor="color">{t('Primary Color')}</FormLabel>
                    <div className="flex flex-row gap-2 items-center">
                      <ColorPicker
                        value={field.value as string}
                        onChange={(color) => field.onChange(color)}
                        className="flex flex-row gap-2 items-center"
                      />
                      <FormMessage />
                    </div>
                  </FormItem>
                )}
              />
            </div>
          </div>

          {/* Powered By */}
          <div className="space-y-2">
            <div className="text-base font-semibold">{t('Powered By Badge')}</div>
            <p className="text-sm text-muted-foreground">
              {platform.plan.showPoweredBy
                ? t('The "Powered by thinkfleet.ai" badge is currently visible to your users. Upgrade your plan to remove it.')
                : t('The "Powered by thinkfleet.ai" badge is hidden. Your users see a fully white-labeled experience.')}
            </p>
          </div>

          {form?.formState?.errors?.root?.serverError && (
            <FormMessage>
              {form.formState.errors.root.serverError.message}
            </FormMessage>
          )}

          <div className="flex gap-2 justify-end mt-4">
            <Button
              type="submit"
              loading={isPending}
              disabled={!canSave || !form.formState.isValid}
            >
              {t('Save Changes')}
            </Button>
          </div>
        </form>
      </Form>
    </>
  );
};
