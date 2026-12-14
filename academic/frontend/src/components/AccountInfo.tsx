import { InfoPopover } from './InfoPopover';

export function AccountInfo() {
  return <div className="label-row">
    <label htmlFor="email">Adresă de e-mail <span className="visually-hidden">(obligatoriu)</span></label>
    <InfoPopover label="Informații despre cont" tooltip>
      Folosește datele de acces primite de la clinică.
    </InfoPopover>
  </div>;
}
