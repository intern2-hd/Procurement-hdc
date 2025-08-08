import {
  AlertDialog,
  AlertDialogTrigger,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogCancel,
  AlertDialogAction,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Trash2 } from "lucide-react";
import { useState } from "react";

interface DeleteConfirmationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  itemName: string;
  strict?: boolean;
  confirmPhrase?: string;
  className?: string;
  variant?: "link" | "destructive" | "default" | "outline" | "secondary" | "ghost";
  size?: "default" | "sm" | "lg" | "icon" | null | undefined;
}

export function DeleteConfirmationDialog({
  open,
  onOpenChange,
  onConfirm,
  itemName,
  strict = false,
  confirmPhrase = "sudo confirm delete",
  className = "",
  variant = "destructive",
  size = "sm",
}: DeleteConfirmationDialogProps) {
  const [confirmationText, setConfirmationText] = useState("");

  const handleDialogChange = (isOpen: boolean) => {
    if (!isOpen) {
      setConfirmationText("");
    }
    onOpenChange(isOpen);
  };

  const isConfirmDisabled = strict && confirmationText !== confirmPhrase;

  return (
    <AlertDialog open={open} onOpenChange={handleDialogChange}>
      <AlertDialogTrigger asChild>
        <Button variant={variant} size={size} className={className}>
          <Trash2 className="w-4 h-4 mr-1" />
          Delete
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {itemName}</AlertDialogTitle>
          <AlertDialogDescription>
            Are you sure you want to delete "{itemName}"?{" "}
            {strict && (
              <>
                <br />
                Please type <b>{confirmPhrase}</b> below to confirm.
              </>
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>

        {strict && (
          <Input
            value={confirmationText}
            onChange={(e) => setConfirmationText(e.target.value)}
            placeholder="Type confirmation phrase"
          />
        )}

        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm} disabled={isConfirmDisabled}>
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
