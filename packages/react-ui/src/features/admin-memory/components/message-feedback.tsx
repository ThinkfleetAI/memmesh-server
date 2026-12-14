import { MemoryFeedbackRating } from '@activepieces/shared';
import { useMutation } from '@tanstack/react-query';
import { t } from 'i18next';
import { ThumbsDown, ThumbsUp } from 'lucide-react';
import React, { useState } from 'react';

import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

import { memoryFeedbackApi } from '../lib/memory-feedback-api';

interface MessageFeedbackProps {
  projectId: string;
  memoryId?: string;
  responseId?: string;
  className?: string;
}

export const MessageFeedback: React.FC<MessageFeedbackProps> = ({
  projectId,
  memoryId,
  responseId,
  className,
}) => {
  const [rated, setRated] = useState<MemoryFeedbackRating | null>(null);
  const [showComment, setShowComment] = useState(false);
  const [comment, setComment] = useState('');

  const feedbackMutation = useMutation({
    mutationFn: (params: {
      rating: MemoryFeedbackRating;
      comment?: string;
    }) => {
      if (!memoryId) return Promise.resolve();
      return memoryFeedbackApi.submit(projectId, {
        memoryId,
        responseId,
        rating: params.rating,
        comment: params.comment,
      });
    },
    onSuccess: () => {
      toast.success(t('Thanks for your feedback'));
    },
  });

  const handleRate = (rating: MemoryFeedbackRating) => {
    setRated(rating);
    if (rating === MemoryFeedbackRating.NEGATIVE) {
      setShowComment(true);
    } else {
      feedbackMutation.mutate({ rating });
    }
  };

  const handleSubmitComment = () => {
    feedbackMutation.mutate({
      rating: MemoryFeedbackRating.NEGATIVE,
      comment: comment.trim() || undefined,
    });
    setShowComment(false);
  };

  if (rated && !showComment) {
    return (
      <div
        className={cn(
          'flex items-center gap-1 text-xs text-muted-foreground',
          className,
        )}
      >
        {rated === MemoryFeedbackRating.POSITIVE ? (
          <ThumbsUp className="size-3 text-green-500" />
        ) : (
          <ThumbsDown className="size-3 text-red-500" />
        )}
      </div>
    );
  }

  return (
    <div
      className={cn(
        'flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity',
        className,
      )}
    >
      <Button
        variant="ghost"
        size="icon"
        className="h-6 w-6"
        onClick={() => handleRate(MemoryFeedbackRating.POSITIVE)}
        disabled={feedbackMutation.isPending}
      >
        <ThumbsUp className="size-3 text-muted-foreground hover:text-green-500" />
      </Button>
      <Popover open={showComment} onOpenChange={setShowComment}>
        <PopoverTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6"
            onClick={() => handleRate(MemoryFeedbackRating.NEGATIVE)}
            disabled={feedbackMutation.isPending}
          >
            <ThumbsDown className="size-3 text-muted-foreground hover:text-red-500" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-72" align="start">
          <div className="grid gap-2">
            <p className="text-sm font-medium">
              {t('What went wrong?')}
            </p>
            <Textarea
              placeholder={t('Optional: tell us what was incorrect...')}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              rows={2}
              className="text-sm"
            />
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setShowComment(false);
                  setRated(null);
                }}
              >
                {t('Cancel')}
              </Button>
              <Button
                size="sm"
                onClick={handleSubmitComment}
                disabled={feedbackMutation.isPending}
              >
                {t('Submit')}
              </Button>
            </div>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
};
