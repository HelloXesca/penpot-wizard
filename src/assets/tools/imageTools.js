import { ClientQueryType, ToolResponse } from '@/types/types';
import { z } from 'zod';
import { sendMessageToPlugin } from '@/utils/pluginUtils';
import { generateImageFromPrompt } from '@/utils/imageUtils';
import { imageUrlDecision, hostOf, lastUserText } from '@/utils/imageUrlPolicy';
import { requestApproval } from '@/stores/approvalStore';
import { noteDeclined, sayWhoseNo } from '@/stores/turnBudget';
import { getActiveMessages } from '@/stores/activeConversationStore';
import { $imagesEnabled } from '@/stores/settingsStore';

export const imageTools = [
  {
    id: "generate-image",
    name: "generateImage",
    description: `
      Use this tool to generate an image from a text prompt (AI image generation) and set it as the fill/background of an existing shape.
      
      Workflow: Generates the image using the configured AI image model, adds it to the Penpot project, then applies it as the shape's fill.
      
      Use when you need to:
      - Create AI-generated artwork inside a shape the user selected
      - Visualize a text description as an image background
      - Generate illustrations, icons, or graphics for a rectangle/ellipse/board
      
      The shape must already exist on the page. Use get-current-page or get-selected-shapes to obtain shape IDs.
    `,
    inputSchema: z.object({
      shapeId: z.string().describe('ID of the shape to fill with the generated image'),
      imagePrompt: z.string().describe('Text description of the image to generate (detailed prompts produce better results)'),
      width: z.number().positive().optional().describe('Optional. Only the width/height ratio is used (square, landscape or portrait); the image is generated at a supported size and scaled to the shape. Usually omit: the shape\'s size is used.'),
      height: z.number().positive().optional().describe('Optional. See width. Usually omit.'),
    }),
    function: async ({ shapeId, imagePrompt, width, height }) => {
      // SRS-20 FR-9.1: Images is off in Settings > Models. No plugin message, no image request.
      if (!$imagesEnabled.get()) {
        return { ...ToolResponse, success: false, message: 'Image generation is turned off in Settings > Models.', payload: { error: 'images-off' } };
      }
      try {
        let targetWidth = width;
        let targetHeight = height;

        if (targetWidth == null || targetHeight == null) {
          const getShapeRes = await sendMessageToPlugin(ClientQueryType.GET_SHAPE, { shapeId, keepNotice: true });
          if (!getShapeRes.success || !getShapeRes.payload?.shape) {
            return {
              ...ToolResponse,
              success: false,
              message: getShapeRes.message || 'Failed to get shape',
              payload: { error: getShapeRes.payload?.error },
            };
          }
          const shape = getShapeRes.payload.shape;
          targetWidth = targetWidth ?? shape.width;
          targetHeight = targetHeight ?? shape.height;
        }

        const roundedWidth = Math.round(targetWidth || 1024);
        const roundedHeight = Math.round(targetHeight || 1024);
        const { uint8Array, mediaType } = await generateImageFromPrompt(imagePrompt, { width: roundedWidth, height: roundedHeight });

        const imageName = `img-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
        const addImageRes = await sendMessageToPlugin(ClientQueryType.ADD_IMAGE, {
          keepNotice: true,
          name: imageName,
          data: uint8Array,
          mimeType: mediaType,
        });

        if (!addImageRes.success || !addImageRes.payload?.newImageData) {
          return {
            ...ToolResponse,
            success: false,
            message: addImageRes.message || 'Failed to add image to project',
            payload: { error: addImageRes.payload?.error },
          };
        }

        const newImageData = addImageRes.payload.newImageData;
        const fillImage = {
          id: newImageData.id,
          width: newImageData.width,
          height: newImageData.height,
          mtype: newImageData.mtype ?? newImageData.mimeType ?? mediaType,
          keepAspectRatio: true,
        };

        const modifyRes = await sendMessageToPlugin(ClientQueryType.MODIFY_SHAPE, {
          keepNotice: true,
          shapeId,
          propertiesToModify: {
            fills: [{ fillImage, fillOpacity: 1 }],
          },
        });

        if (!modifyRes.success) {
          return {
            ...ToolResponse,
            success: false,
            message: modifyRes.message || 'Image generated but failed to apply to shape',
            payload: {
              error: modifyRes.payload?.error,
              imageId: newImageData.id,
            },
          };
        }

        return {
          ...ToolResponse,
          success: true,
          message: 'Image generated and applied to shape successfully',
          payload: {
            shapeId,
            imageId: newImageData.id,
          },
        };
      } catch (error) {
        return {
          ...ToolResponse,
          success: false,
          message: `Error generating image: ${error instanceof Error ? error.message : 'Unknown error'}`,
          payload: { error: error instanceof Error ? error.message : 'Unknown error' },
        };
      }
    },
  },
  {
    id: "set-image-from-url",
    name: "setImageFromUrl",
    description: `
      Use this tool to set an image from a URL as the fill/background of an existing shape.
      
      Workflow: Downloads the image from the provided URL, adds it to the Penpot project, then applies it as the shape's fill.
      
      Use when you need to:
      - Place an existing image (from a URL) as the background of a shape
      - Use stock photos, icons, or other hosted images in a design
      - Apply images the user provides via URL to a selected shape
      
      The shape must already exist on the page. The URL must be publicly accessible.
      URLs the user typed and images on known stock hosts (Unsplash, Pexels, Pixabay, Wikimedia, GitHub raw,
      picsum, placehold.co, imgur) are used directly; any other address waits for the user's approval.
    `,
    inputSchema: z.object({
      shapeId: z.string().describe('ID of the shape to fill with the image'),
      imageUrl: z.string().url().describe('Public URL of the image (e.g. https://example.com/image.png)'),
    }),
    function: async ({ shapeId, imageUrl }, options) => {
      try {
        // PYA VULN-005: Penpot's server fetches this URL. Unknown hosts need the user's OK.
        const decision = imageUrlDecision(imageUrl, lastUserText(getActiveMessages()));
        if (decision === 'refuse') {
          return { ...ToolResponse, success: false, message: 'Only http and https image URLs can be used.', payload: { error: 'url' } };
        }
        if (decision === 'ask') {
          const approved = await requestApproval({
            toolId: 'set-image-from-url',
            toolCallId: options?.toolCallId,
            title: `Download an image from ${hostOf(imageUrl)}?`,
            summary: `Penpot will fetch ${imageUrl} and place it in the design. Only allow it if you trust this address.`,
            input: { shapeId, imageUrl },
            signal: options?.abortSignal,
          });
          if (!approved) {
            if (!options?.abortSignal?.aborted) noteDeclined(`Download an image from ${hostOf(imageUrl)}.`);
            return {
              ...ToolResponse,
              success: false,
              message: `The user did not allow this image address. Use an image the user gives you, or a known stock image host. ${sayWhoseNo()}`,
              payload: { declined: true },
            };
          }
        }
        const imageName = `img-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
        const addImageRes = await sendMessageToPlugin(ClientQueryType.ADD_IMAGE, {
          keepNotice: true,
          name: imageName,
          url: imageUrl,
        });

        if (!addImageRes.success || !addImageRes.payload?.newImageData) {
          return {
            ...ToolResponse,
            success: false,
            message: addImageRes.message || 'Failed to add image from URL',
            payload: { error: addImageRes.payload?.error },
          };
        }

        const newImageData = addImageRes.payload.newImageData;
        const fillImage = {
          id: newImageData.id,
          width: newImageData.width,
          height: newImageData.height,
          mtype: newImageData.mtype ?? newImageData.mimeType ?? 'image/png',
          keepAspectRatio: true,
        };

        const modifyRes = await sendMessageToPlugin(ClientQueryType.MODIFY_SHAPE, {
          keepNotice: true,
          shapeId,
          propertiesToModify: {
            fills: [{ fillImage, fillOpacity: 1 }],
          },
        });

        if (!modifyRes.success) {
          return {
            ...ToolResponse,
            success: false,
            message: modifyRes.message || 'Image added but failed to apply to shape',
            payload: {
              error: modifyRes.payload?.error,
              imageId: newImageData.id,
            },
          };
        }

        return {
          ...ToolResponse,
          success: true,
          message: 'Image from URL applied to shape successfully',
          payload: {
            shapeId,
            imageId: newImageData.id,
          },
        };
      } catch (error) {
        return {
          ...ToolResponse,
          success: false,
          message: `Error setting image from URL: ${error instanceof Error ? error.message : 'Unknown error'}`,
          payload: { error: error instanceof Error ? error.message : 'Unknown error' },
        };
      }
    },
  },
];
