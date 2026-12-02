/**
 * PRAKIVA — InlineChannelEditor
 * Reusable UI or supporting logic for inline channel editor.
 */
import type { InlineChannelEditorProps } from './types';
import { editorRegistry } from '../../config/editor-registry';

/** Render inline channel editor using the supplied properties and local state. */
const InlineChannelEditor: React.FC<InlineChannelEditorProps> = props => {
    const Editor = editorRegistry[props.policy];
    // Curve policies are rendered by the unified multi-channel editor on ControlEditorPage.
    if (!Editor) return null;
    return <Editor {...props} />;
};

export default InlineChannelEditor;
