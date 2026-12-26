import { Icon } from './Icon';

export function ErrorText({ id, message }: { id: string; message: string }) {
  return (
    <p className="error" id={id} role="alert">
      <Icon name="warn" small />
      {message}
    </p>
  );
}
