import { Children, isValidElement, useId, useRef, useState } from 'react';
import type { ReactElement, ReactNode } from 'react';
import * as Select from '@radix-ui/react-select';
import { Check, ChevronDown, ChevronUp } from 'lucide-react';

interface Props {
  children: ReactNode; value?: string; defaultValue?: string; name?: string; id?: string;
  onValueChange?: (value: string) => void; 'aria-label'?: string; 'aria-describedby'?: string;
  required?: boolean;
}

// Radix owns selection, typeahead, focus, dismissal and form serialization.
export function CustomSelect({ children, value, defaultValue, onValueChange, name, id, required, ...aria }: Props) {
  const generatedId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const options = Children.toArray(children).filter(isValidElement) as ReactElement<{ value?: string | number; disabled?: boolean; children: ReactNode }>[];
  const placeholder = options.find(option => option.props.value === '')?.props.children ?? 'Alege';
  return <Select.Root open={open} onOpenChange={setOpen} value={value} defaultValue={defaultValue} onValueChange={onValueChange} name={name} required={required}>
    <Select.Trigger ref={trigger} id={id ?? generatedId} className="custom-select-trigger" {...aria}>
      <Select.Value placeholder={placeholder} /><Select.Icon><ChevronDown aria-hidden="true" /></Select.Icon>
    </Select.Trigger>
    <Select.Portal container={trigger.current?.closest<HTMLElement>('.calendar-picker') ?? document.querySelector<HTMLElement>('.clinical')}>
    <Select.Content data-select-popup className="custom-select-popup" position="popper" sideOffset={5} collisionPadding={8} onEscapeKeyDown={event => event.stopPropagation()}>
      <Select.ScrollUpButton className="custom-select-scroll"><ChevronUp /></Select.ScrollUpButton>
      <Select.Viewport>{options.filter(option => option.props.value !== '').map((option, index) => {
        const optionValue = String(option.props.value ?? option.props.children);
        return <Select.Item className="custom-select-option" value={optionValue} disabled={option.props.disabled} key={index}>
          <Select.ItemText>{option.props.children}</Select.ItemText><Select.ItemIndicator><Check aria-hidden="true" /></Select.ItemIndicator>
        </Select.Item>;
      })}</Select.Viewport>
      <Select.ScrollDownButton className="custom-select-scroll"><ChevronDown /></Select.ScrollDownButton>
    </Select.Content>
    </Select.Portal>
  </Select.Root>;
}
